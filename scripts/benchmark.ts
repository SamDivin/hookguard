import fs from "node:fs";
import os from "node:os";
import express from "express";
import { verify, sign, type KeyRing } from "../src/shared/signature.js";
import { createService } from "../src/server/service.js";
const key = Buffer.alloc(32, 7),
  keys: KeyRing = new Map([["momo-sim", new Map([["current", key]])]]),
  now = Math.floor(Date.now() / 1000),
  original = Buffer.from(
    JSON.stringify({
      eventId: "benchmark",
      reference: "benchmark-ref",
      sequence: 1,
      state: "FUNDED",
      amount: 125000,
      currency: "RWF",
    }),
  ),
  raw = Buffer.concat([original, Buffer.alloc(16384 - original.length, 0x20)]);
const cases = {
  forged: {
    timestamp: String(now),
    keyId: "current",
    signature: "v1=" + "0".repeat(64),
  },
  expired: {
    timestamp: String(now - 301),
    keyId: "current",
    signature: sign(raw, String(now - 301), key),
  },
};
const summary = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y),
    p = (n: number) => a[Math.min(a.length - 1, Math.ceil(a.length * n) - 1)];
  return {
    samples: a.length,
    p50_ms: p(0.5),
    p95_ms: p(0.95),
    p99_ms: p(0.99),
    max_ms: a.at(-1)!,
    samples_ge_5ms: a.filter((x) => x >= 5).length,
  };
};
const authDecision: any = {},
  httpRoundTrip: any = {},
  serverAuthDecision: any = {};
for (const [name, headers] of Object.entries(cases)) {
  for (let n = 0; n < 2000; n++)
    if (verify(raw, "momo-sim", headers, keys, now).ok)
      throw Error("BENCHMARK_CONTROL_INVALID");
  const samples = [];
  for (let n = 0; n < 10000; n++) {
    const start = process.hrtime.bigint();
    const decision = verify(raw, "momo-sim", headers, keys, now);
    samples.push(Number(process.hrtime.bigint() - start) / 1e6);
    if (decision.ok) throw Error("UNEXPECTED_AUTH_SUCCESS");
  }
  authDecision[name] = summary(samples);
}
const s = await createService({ keys, auto: false, demoSimulator: false });
const app = express();
app.use("/apps/hookguard", s.app);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((r) => server.once("listening", r));
const origin = "http://127.0.0.1:" + (server.address() as any).port;
try {
  for (const [name, headers] of Object.entries(cases)) {
    const elapsed: number[] = [],
      internal: number[] = [];
    for (let n = 0; n < 450; n++) {
      const start = process.hrtime.bigint();
      const response = await fetch(
        origin + "/apps/hookguard/api/hooks/momo-sim",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Hook-Timestamp": headers.timestamp,
            "X-Hook-Key-Id": headers.keyId,
            "X-Hook-Signature": headers.signature,
          },
          body: raw,
        },
      );
      await response.json();
      const duration = Number(process.hrtime.bigint() - start) / 1e6;
      if (response.status !== 401) throw Error("HTTP_REJECTION_CONTROL_FAILED");
      if (n >= 50) {
        elapsed.push(duration);
        const ms = Number(
          response.headers.get("Server-Timing")?.match(/dur=([\d.]+)/)?.[1],
        );
        if (!Number.isFinite(ms)) throw Error("SERVER_TIMING_MISSING");
        internal.push(ms);
      }
    }
    httpRoundTrip[name] = summary(elapsed);
    serverAuthDecision[name] = summary(internal);
  }
  if (
    Number(
      (await s.db.query<any>("SELECT count(*) n FROM hook_inbox")).rows[0].n,
