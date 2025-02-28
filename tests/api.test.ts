import { beforeAll, afterAll, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import crypto from "node:crypto";
import { createService } from "../src/server/service.js";
import { createPipeline } from "../src/server/pipeline.js";
import { sign, type KeyRing } from "../src/shared/signature.js";
let s: Awaited<ReturnType<typeof createService>>, host: express.Express;
const base = "/apps/hookguard/api",
  key = Buffer.alloc(32, 7),
  keys: KeyRing = new Map([
    ["momo-sim", new Map([["current", key]])],
    ["bank-sim", new Map([["current", Buffer.alloc(32, 8)]])],
  ]),
  tokens: Record<string, string> = {},
  uuid = () => crypto.randomUUID();
const event = (
  sequence = 1,
  state = "FUNDED",
  reference = "ref-" + uuid(),
) => ({
  eventId: "evt-" + uuid(),
  reference,
  sequence,
  state,
  amount: 125000,
  currency: "RWF",
});
const op = (method: "get" | "post", path: string, body?: any, user = "sam") =>
  request(host)
    [method](base + path)
    .set("Authorization", "Bearer " + tokens[user])
    .send(body);
function deliver(
  body: any,
  {
    provider = "momo-sim",
    timestamp = String(Math.floor(Date.now() / 1000)),
    raw = JSON.stringify(body),
    signature = sign(
      Buffer.from(raw),
      timestamp,
      keys.get(provider)?.get("current") ?? key,
    ),
    keyId = "current",
  } = {},
) {
  return request(host)
    .post(base + "/hooks/" + provider)
    .set("Content-Type", "application/json")
    .set("X-Hook-Timestamp", timestamp)
    .set("X-Hook-Key-Id", keyId)
    .set("X-Hook-Signature", signature)
    .send(raw);
}
const detail = (e: any, provider = "momo-sim") =>
  op("get", "/events/" + provider + "/" + e.eventId);
async function wait(e: any, status: string, provider = "momo-sim") {
  for (let n = 0; n < 160; n++) {
    const r = await detail(e, provider);
    if (r.body.status === status) return r.body;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error("STATUS_TIMEOUT_" + status);
}
async function drain(e: any, status = "PROCESSED") {
  await s.pipeline.dispatch();
  return wait(e, status);
}
beforeAll(async () => {
  s = await createService({
    keys,
    auto: false,
    redisUrl: process.env.TEST_REDIS_URL,
    namespace: "hookguard-test-" + uuid(),
    backoff: 20,
    failAfterCommitOnce: true,
  });
  host = express();
  host.use("/apps/hookguard", s.app);
  for (const userId of ["sam", "ines"]) {
    const r = await request(host)
      .post(base + "/session")
      .set("X-Requested-With", "progression")
      .send({ userId, password: "demo-progress2023", channel: "mobile" });
    expect(r.status).toBe(201);
    tokens[userId] = r.body.token;
  }
}, 30000);
afterAll(async () => {
  await s.pipeline.queue?.obliterate({ force: true });
  await s.dispose();
});
it("public provider hook authenticates raw bytes before JSON parsing or SQL insertion", async () => {
  const e = event(),
    raw = JSON.stringify(e);
  expect(
    (
      await deliver(e, {
        raw: raw + " ",
        signature: sign(
          Buffer.from(raw),
          String(Math.floor(Date.now() / 1000)),
          key,
        ),
      })
    ).status,
  ).toBe(401);
  expect(
    (await deliver(e, { raw: "not-json", signature: "v1=" + "0".repeat(64) }))
      .status,
  ).toBe(401);
  expect((await detail(e)).status).toBe(404);
});
it("valid exact bytes persist a durable accepted event without waiting for its worker", async () => {
  const e = event(),
    r = await deliver(e);
  expect(r.status).toBe(202);
  expect(r.body.status).toBe("PENDING");
  const d = (await detail(e)).body;
  expect(Buffer.from(d.raw_base64, "base64").toString()).toBe(
    JSON.stringify(e),
  );
  expect(d.effect).toBe(null);
  expect(d.digest).toBe(
    crypto.createHash("sha256").update(JSON.stringify(e)).digest("hex"),
  );
});
it("expired and future signed requests, unknown providers and keys are rejected without inbox growth", async () => {
  const e = event();
  for (const seconds of [-301, 301])
    expect(
      (
        await deliver(e, {
          timestamp: String(Math.floor(Date.now() / 1000) + seconds),
        })
      ).status,
    ).toBe(401);
  expect((await deliver(e, { provider: "unknown" })).status).toBe(404);
  expect((await deliver(e, { keyId: "constructor" })).status).toBe(401);
  expect((await detail(e)).status).toBe(404);
});
it("oversized/compressed/non-JSON bodies and authenticated schema injections are rejected", async () => {
  const e = event();
  expect((await deliver(e, { raw: "x".repeat(17000) })).status).toBe(413);
  expect((await deliver(e).set("Content-Encoding", "gzip")).status).toBe(415);
  expect((await deliver(e).set("Content-Type", "text/plain")).status).toBe(415);
  expect((await deliver({ ...e, actor: "admin" })).status).toBe(400);
  expect((await deliver({ ...e, amount: 1.5 })).status).toBe(400);
  expect((await deliver(e, { raw: "" })).status).toBe(400);
});
it("concurrent identical provider event IDs acknowledge once; changed raw bytes under that ID conflict", async () => {
  const e = event(),
    r = await Promise.all([deliver(e), deliver(e), deliver(e)]);
  expect(r.every((x) => x.status === 202)).toBe(true);
  expect(r.filter((x) => !x.body.duplicate)).toHaveLength(1);
  expect((await deliver({ ...e, amount: 2 })).status).toBe(409);
  expect((await deliver(e, { raw: JSON.stringify(e) + " " })).status).toBe(409);
});
it("provider namespaces isolate the same event ID and reference", async () => {
  const e = event();
  expect((await deliver(e)).status).toBe(202);
  expect((await deliver(e, { provider: "bank-sim" })).status).toBe(202);
  await s.pipeline.dispatch();
  await wait(e, "PROCESSED");
  await wait(e, "PROCESSED", "bank-sim");
  expect(
    (
      await s.db.query("SELECT * FROM hook_effects WHERE event_id=$1", [
        e.eventId,
      ])
    ).rows,
  ).toHaveLength(2);
});
it("processing and lost worker acknowledgement produce one effect, not duplicate ledger projection", async () => {
  const e = event();
  await deliver(e);
  const d = await drain(e);
  await s.pipeline.attempt("momo-sim", e.eventId, 1, false);
  expect(d.status).toBe("PROCESSED");
  expect(
    (await detail(e)).body.attemptsLog.filter(
      (x: any) => x.outcome === "APPLIED",
    ),
  ).toHaveLength(1);
  const lost = s.pipeline.lastAckLoss();
  expect(lost).toBeTruthy();
  await s.pipeline.attempt("momo-sim", lost!, 1, false);
  expect(
    (
      await s.db.query(
        "SELECT * FROM hook_effects WHERE provider=$1 AND event_id=$2",
        ["momo-sim", lost],
      )
    ).rows,
  ).toHaveLength(1);
});
it("out-of-order settlement exhausts bounded retries into an inspectable SQL dead letter", async () => {
  const e = event(3, "SETTLED");
  await deliver(e);
  const d = await drain(e, "DEAD");
  expect(d.attempts).toBe(3);
  expect(d.last_error).toBe("SEQUENCE_GAP");
  expect(d.attemptsLog.map((x: any) => x.outcome)).toEqual([
    "RETRY",
    "RETRY",
    "DEAD",
  ]);
  expect(d.effect).toBe(null);
});
it("an authorized replay after missing predecessors advances generation and preserves old attempt evidence", async () => {
  const ref = "ref-" + uuid(),
    late = event(3, "SETTLED", ref);
  await deliver(late);
  await drain(late, "DEAD");
  for (const [seq, state] of [
    [1, "FUNDED"],
    [2, "DISPATCHED"],
  ] as const) {
    const e = event(seq, state, ref);
    await deliver(e);
    await drain(e);
  }
  const replay = await op(
    "post",
    "/events/momo-sim/" + late.eventId + "/replay",
    { expectedGeneration: 1, reason: "Predecessor events now committed" },
  );
  expect(replay.status).toBe(201);
  expect(replay.body.generation).toBe(2);
  expect(
    (
      await op("post", "/events/momo-sim/" + late.eventId + "/replay", {
        expectedGeneration: 1,
        reason: "duplicate stale command",
      })
    ).status,
  ).toBe(409);
  const done = await drain(late);
  expect(done.effect.state).toBe("SETTLED");
  expect(done.attemptsLog).toHaveLength(4);
  expect(done.replays[0].actor).toBe("sam");
  expect(done.replays[0].reason).toContain("Predecessor");
  await s.pipeline.attempt("momo-sim", late.eventId, 1, true);
  expect((await detail(late)).body.generation).toBe(2);
});
it("view-only operators cannot simulate, dispatch, replay or bypass intent/origin checks", async () => {
  const e = event(3, "SETTLED");
  await deliver(e);
  await drain(e, "DEAD");
  for (const route of [
    "/dispatch",
    "/simulator",
    "/events/momo-sim/" + e.eventId + "/replay",
  ])
    expect((await op("post", route, {}, "ines")).status).toBe(403);
  expect((await request(host).get(base + "/workspace")).status).toBe(401);
  expect(
    (
      await request(host)
        .post(base + "/dispatch")
        .send({})
    ).status,
  ).toBe(403);
  expect(
    (await op("post", "/dispatch", {}).set("Origin", "https://evil.example"))
      .status,
  ).toBe(403);
});
it("changed principal and stale sequence events never silently rewrite a newer projection", async () => {
  const ref = "ref-" + uuid(),
    first = event(1, "FUNDED", ref);
  await deliver(first);
  await drain(first);
  const mismatch = { ...event(2, "DISPATCHED", ref), amount: 3 };
  await deliver(mismatch);
  expect((await drain(mismatch, "DEAD")).last_error).toBe("MONEY_MISMATCH");
  const stale = event(1, "FUNDED", ref);
  await deliver(stale);
  expect((await drain(stale, "DEAD")).last_error).toBe("STALE_SEQUENCE");
  const stream = (
    await s.db.query<any>(
      "SELECT * FROM hook_streams WHERE provider=$1 AND reference=$2",
      ["momo-sim", ref],
    )
  ).rows[0];
  expect(stream.sequence).toBe(1);
  expect(Number(stream.amount)).toBe(125000);
});
it("durable accepted intent survives pipeline recreation before queue dispatch", async () => {
  const e = event();
  await deliver(e);
  const other = await createPipeline(s.db, {
    auto: false,
    redisUrl: process.env.TEST_REDIS_URL,
    namespace: "hookguard-recreated-" + uuid(),
    backoff: 20,
  });
  try {
    await other.dispatch();
    await wait(e, "PROCESSED");
  } finally {
    await other.queue?.obliterate({ force: true });
    await other.dispose();
  }
});
it("immutable envelope/effect/attempt/replay evidence rejects ordinary DML edits", async () => {
  const e = event();
  await deliver(e);
  await drain(e);
  for (const sql of [
    "UPDATE hook_inbox SET digest='changed' WHERE event_id=$1",
    "DELETE FROM hook_inbox WHERE event_id=$1",
    "UPDATE hook_effects SET amount=1 WHERE event_id=$1",
    "DELETE FROM hook_attempts WHERE event_id=$1",
  ]) {
    await expect(s.db.query(sql, [e.eventId])).rejects.toThrow();
  }
  await expect(
    s.db.exec("UPDATE hook_replays SET reason='tampered'"),
  ).rejects.toThrow();
});
it("signed demo fixture uses no arbitrary target URL and is delivered through the actual public hook", async () => {
  const e = event(),
    r = await op("post", "/simulator", {
      provider: "momo-sim",
      scenario: "VALID",
      event: e,
    });
  expect(r.status).toBe(201);
  expect(Object.keys(r.body)).not.toContain("secret");
  const hook = await deliver(e, {
    raw: r.body.raw,
    timestamp: r.body.timestamp,
    signature: r.body.signature,
  });
  expect(hook.status).toBe(202);
  expect(
    (
      await op("post", "/simulator", {
        provider: "momo-sim",
        scenario: "VALID",
        event: e,
        url: "https://example.com",
      })
    ).status,
  ).toBe(400);
});
it("worker metadata truthfully distinguishes SQL preview from actual Redis jobs", async () => {
  const r = await op("get", "/workspace");
  expect(r.body.worker.mode).toBe(
    process.env.TEST_REDIS_URL
      ? "BullMQ / Redis"
      : "Portable SQL runner · manual, not BullMQ",
  );
  if (s.pipeline.queue) {
    const counts = await s.pipeline.queue.getJobCounts("completed", "failed");
    expect(counts.completed).toBeGreaterThan(0);
    expect(counts.failed).toBeGreaterThan(0);
  }
});
