import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import crypto from "node:crypto";
import type { Database } from "./database.js";
export type PipelineOptions = {
  redisUrl?: string;
  namespace?: string;
  auto?: boolean;
  backoff?: number;
  failAfterCommitOnce?: boolean;
};
class Rejection extends Error {}
export async function createPipeline(
  db: Database,
  options: PipelineOptions = {},
) {
  const name =
    options.namespace ??
    "hookguard-" +
      crypto
        .createHash("sha256")
        .update(
          process.env.DATABASE_URL ?? process.env.DATABASE_PATH ?? "portable",
        )
        .digest("hex")
        .slice(0, 16);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(name)) throw Error("INVALID_NAMESPACE");
  let connection: IORedis | undefined,
    queue: Queue | undefined,
    worker: Worker | undefined,
    timer: ReturnType<typeof setInterval> | undefined,
    closed = false,
    busy = false,
    loseAck = options.failAfterCommitOnce ?? false,
    lastAckLoss: string | null = null;
  const faults: string[] = [];
  const fault = (s: string) => {
    faults.push(s);
    if (faults.length > 20) faults.shift();
  };
  async function attempt(
    provider: string,
    id: string,
    generation: number,
    final: boolean,
  ) {
    let applied = false;
    try {
      await db.transaction(async (tx) => {
        const r = (
          await tx.query<any>(
            "SELECT * FROM hook_inbox WHERE provider=$1 AND event_id=$2 FOR UPDATE",
            [provider, id],
          )
        ).rows[0];
        if (
          !r ||
          r.status === "PROCESSED" ||
          r.status === "DEAD" ||
          r.generation !== generation
        )
          return;
        const p = r.payload;
        await tx.query(
          "INSERT INTO hook_streams(provider,reference,sequence,state,amount,currency) VALUES($1,$2,0,'NONE',$3,$4) ON CONFLICT DO NOTHING",
          [provider, p.reference, p.amount, p.currency],
        );
        const stream = (
          await tx.query<any>(
            "SELECT * FROM hook_streams WHERE provider=$1 AND reference=$2 FOR UPDATE",
            [provider, p.reference],
          )
        ).rows[0];
        if (p.sequence !== stream.sequence + 1)
          throw new Rejection(
            p.sequence <= stream.sequence ? "STALE_SEQUENCE" : "SEQUENCE_GAP",
          );
        if (
          Number(stream.amount) !== p.amount ||
          stream.currency !== p.currency
        )
          throw new Rejection("MONEY_MISMATCH");
        if (
          !(
            (stream.state === "NONE" && p.state === "FUNDED") ||
            (stream.state === "FUNDED" && p.state === "DISPATCHED") ||
            (stream.state === "DISPATCHED" &&
              ["SETTLED", "FAILED"].includes(p.state))
          )
        )
          throw new Rejection("ILLEGAL_STATE");
        await tx.query(
          "INSERT INTO hook_effects(provider,event_id,reference,sequence,state,amount,currency) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            provider,
            id,
            p.reference,
            p.sequence,
            p.state,
            p.amount,
            p.currency,
          ],
        );
        await tx.query(
          "UPDATE hook_streams SET sequence=$3,state=$4 WHERE provider=$1 AND reference=$2",
          [provider, p.reference, p.sequence, p.state],
        );
        await tx.query(
          "INSERT INTO hook_attempts(provider,event_id,generation,attempt,outcome) VALUES($1,$2,$3,$4,'APPLIED')",
          [provider, id, generation, r.attempts + 1],
        );
        await tx.query(
          "UPDATE hook_inbox SET status='PROCESSED',attempts=attempts+1,last_error=NULL,processed_at=clock_timestamp() WHERE provider=$1 AND event_id=$2",
          [provider, id],
        );
        applied = true;
      });
      if (applied && loseAck) {
        loseAck = false;
        lastAckLoss = id;
        throw Error("ACK_LOST_AFTER_SQL_COMMIT");
      }
    } catch (e) {
      const code = e instanceof Rejection ? e.message : "PROCESSING_RETRY";
      await db.transaction(async (tx) => {
        const r = (
          await tx.query<any>(
            "SELECT * FROM hook_inbox WHERE provider=$1 AND event_id=$2 FOR UPDATE",
            [provider, id],
          )
        ).rows[0];
        if (
          !r ||
          r.status === "PROCESSED" ||
          r.status === "DEAD" ||
          r.generation !== generation
        )
          return;
        await tx.query(
          "INSERT INTO hook_attempts(provider,event_id,generation,attempt,outcome,error) VALUES($1,$2,$3,$4,$5,$6)",
          [
            provider,
            id,
            generation,
            r.attempts + 1,
            final ? "DEAD" : "RETRY",
            code,
          ],
        );
        await tx.query(
          "UPDATE hook_inbox SET status=$3,attempts=attempts+1,last_error=$4 WHERE provider=$1 AND event_id=$2",
          [provider, id, final ? "DEAD" : "RETRYING", code],
        );
      });
      throw e;
    }
  }
  if (options.redisUrl) {
    connection = new IORedis(options.redisUrl, { maxRetriesPerRequest: null });
    connection.on("error", () => fault("REDIS_CONNECTION_ERROR"));
    queue = new Queue(name, { connection: connection as any });
    worker = new Worker(
      name,
      async (job: Job) =>
        attempt(
          job.data.provider,
          job.data.id,
          job.data.generation,
          job.attemptsMade + 1 >= Number(job.opts.attempts ?? 3),
        ),
      { connection: connection as any, concurrency: 2 },
    );
    worker.on("error", () => fault("WORKER_ERROR"));
    worker.on("failed", () => {});
    await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
  }
  async function dispatch() {
    if (busy || closed) return;
    busy = true;
    try {
      const pending = (
        await db.query<any>(
          "SELECT provider,event_id,generation FROM hook_inbox WHERE status IN('PENDING','RETRYING') ORDER BY received_at LIMIT 100",
        )
      ).rows;
      for (const r of pending) {
        if (queue) {
          await queue.add(
            "process",
            { provider: r.provider, id: r.event_id, generation: r.generation },
            {
              jobId:
                r.provider +
                "_" +
                crypto.createHash("sha256").update(r.event_id).digest("hex") +
                "_g" +
                r.generation,
              attempts: 3,
              backoff: { type: "exponential", delay: options.backoff ?? 500 },
              removeOnComplete: false,
              removeOnFail: false,
            },
          );
        } else
          for (let n = 0; n < 3; n++) {
            try {
              await attempt(r.provider, r.event_id, r.generation, n === 2);
              break;
            } catch {}
          }
      }
    } finally {
      busy = false;
    }
  }
  if (options.auto !== false && queue) {
    timer = setInterval(
      () => void dispatch().catch(() => fault("DISPATCH_RETRY_PENDING")),
      1000,
    );
    timer.unref();
    await dispatch();
  }
  return {
    queue,
    dispatch,
    attempt,
    lastAckLoss: () => lastAckLoss,
    snapshot: async () => ({
      mode: queue
        ? "BullMQ / Redis"
        : "Portable SQL runner · manual, not BullMQ",
      counts: queue
        ? await queue.getJobCounts("waiting", "active", "completed", "failed")
        : null,
      faults: [...faults],
    }),
    dispose: async () => {
      closed = true;
      if (timer) clearInterval(timer);
      await worker?.close();
      await queue?.close();
      await connection?.quit();
    },
  };
}
