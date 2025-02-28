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
