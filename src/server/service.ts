import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { z, ZodError } from "zod";
import { openDatabase, type Database } from "./database.js";
import {
  runtime,
  fail,
  hash,
  uid,
  DomainError,
  type Route,
} from "./runtime.js";
import {
  verify,
  sign,
  type KeyRing,
  type HookHeaders,
} from "../shared/signature.js";
import { createPipeline, type PipelineOptions } from "./pipeline.js";
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const providerSchema = z.enum(["momo-sim", "bank-sim"]);
const eventSchema = z
  .object({
    eventId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
    reference: z.string().regex(/^[A-Za-z0-9_-]{3,80}$/),
    sequence: z.number().int().min(1).max(100000),
    state: z.enum(["FUNDED", "DISPATCHED", "SETTLED", "FAILED"]),
    amount: z.number().int().min(1).max(1000000000),
    currency: z.literal("RWF"),
  })
  .strict();
function keyRing(): KeyRing {
  const keys = new Map<string, Map<string, Buffer>>();
  for (const [p, env] of [
    ["momo-sim", "HOOK_MOMO_SECRET"],
    ["bank-sim", "HOOK_BANK_SECRET"],
  ]) {
    const raw = process.env[env];
    if (raw && (!/^[a-fA-F0-9]{64,128}$/.test(raw) || raw.length % 2))
      throw Error("HOOK_KEY_MUST_BE_32_TO_64_HEX_BYTES");
    if (!raw && process.env.NODE_ENV === "production")
      throw Error("CONFIGURE_PROVIDER_HMAC_SECRETS");
    const ring = new Map([
      ["current", raw ? Buffer.from(raw, "hex") : crypto.randomBytes(32)],
    ]);
    const old = process.env[env + "_PREVIOUS"];
    if (old) {
      if (!/^[a-fA-F0-9]{64,128}$/.test(old) || old.length % 2)
        throw Error("INVALID_PREVIOUS_KEY");
      ring.set("previous", Buffer.from(old, "hex"));
    }
    keys.set(p, ring);
  }
  return keys;
}
export async function createService(
  options: PipelineOptions & {
    database?: Database;
    keys?: KeyRing;
    demoSimulator?: boolean;
    now?: () => number;
  } = {},
) {
  const keys = options.keys ?? keyRing(),
    now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const db = options.database ?? (await openDatabase());
  await db.exec(fs.readFileSync(path.join(root, "db/schema.sql"), "utf8"));
  const pipeline = await createPipeline(db, {
    ...options,
    namespace: options.namespace ?? process.env.HOOK_QUEUE_NAMESPACE,
    redisUrl: options.redisUrl ?? process.env.REDIS_URL,
  });
  const simulator =
    options.demoSimulator ??
    (process.env.NODE_ENV !== "production" ||
      process.env.HOOK_DEMO_SIMULATOR === "true");
  async function accept(raw: Buffer, provider: string, headers: HookHeaders) {
    const decision = verify(raw, provider, headers, keys, now());
    if (!decision.ok)
      return fail(
        decision.reason === "PROVIDER" ? 404 : 401,
        "HOOK_AUTHENTICATION_FAILED",
      );
    let data: unknown;
    try {
      data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    } catch {
      fail(400, "INVALID_JSON");
    }
    const event = eventSchema.parse(data),
      digest = crypto.createHash("sha256").update(raw).digest("hex");
    return db.transaction(async (tx) => {
      await tx.query("SELECT id FROM hook_providers WHERE id=$1 FOR UPDATE", [
        provider,
      ]);
      const old = (
        await tx.query<any>(
          "SELECT digest,status,generation FROM hook_inbox WHERE provider=$1 AND event_id=$2",
          [provider, event.eventId],
        )
      ).rows[0];
      if (old) {
        if (old.digest !== digest) fail(409, "EVENT_ID_PAYLOAD_MISMATCH");
        return {
          accepted: true,
          duplicate: true,
          provider,
          eventId: event.eventId,
          status: old.status,
          generation: old.generation,
        };
      }
      await tx.query(
        "INSERT INTO hook_inbox(provider,event_id,digest,raw_base64,payload,signed_at,key_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          provider,
          event.eventId,
          digest,
          raw.toString("base64"),
          JSON.stringify(event),
          decision.timestamp,
          decision.keyId,
        ],
      );
      return {
        accepted: true,
        duplicate: false,
        provider,
        eventId: event.eventId,
        status: "PENDING",
        generation: 1,
      };
    });
  }
  const routes: Route[] = [
    {
      method: "GET",
      path: "workspace",
      roles: ["OPS", "VIEWER"],
      handle: async () => ({
        inbox: (
          await db.query(
            "SELECT provider,event_id,digest,payload,signed_at,key_id,received_at,status,generation,attempts,last_error,processed_at FROM hook_inbox ORDER BY received_at DESC LIMIT 100",
          )
        ).rows,
        streams: (
          await db.query(
            "SELECT * FROM hook_streams ORDER BY provider,reference LIMIT 100",
          )
        ).rows,
        worker: await pipeline.snapshot(),
        simulator,
        scope:
          "Isolated synthetic provider gateway; not a bank integration or a RemitState production adapter.",
      }),
    },
    {
      method: "GET",
      path: "events/:provider/:id",
      roles: ["OPS", "VIEWER"],
      handle: async ({ req }) => {
        const provider = providerSchema.parse(req.params.provider),
          id = z.string().max(80).parse(req.params.id),
          params = [provider, id];
        const event = (
          await db.query<any>(
            "SELECT * FROM hook_inbox WHERE provider=$1 AND event_id=$2",
            params,
          )
        ).rows[0];
        if (!event) fail(404, "EVENT_NOT_FOUND");
        return {
          ...event,
          attemptsLog: (
            await db.query(
              "SELECT * FROM hook_attempts WHERE provider=$1 AND event_id=$2 ORDER BY generation,attempt",
              params,
            )
          ).rows,
          replays: (
            await db.query(
              "SELECT * FROM hook_replays WHERE provider=$1 AND event_id=$2 ORDER BY to_generation",
              params,
            )
          ).rows,
          effect:
            (
              await db.query(
                "SELECT * FROM hook_effects WHERE provider=$1 AND event_id=$2",
                params,
              )
            ).rows[0] ?? null,
        };
      },
    },
    {
      method: "POST",
      path: "dispatch",
      roles: ["OPS"],
      handle: async ({ req }) => {
        z.object({}).strict().parse(req.body);
        await pipeline.dispatch();
        return pipeline.snapshot();
      },
    },
    {
      method: "POST",
      path: "events/:provider/:id/replay",
      roles: ["OPS"],
      handle: async ({ req, user }) => {
        const provider = providerSchema.parse(req.params.provider),
          id = z.string().max(80).parse(req.params.id),
          body = z
            .object({
              expectedGeneration: z.number().int().positive(),
              reason: z.string().trim().min(8).max(200),
            })
            .strict()
            .parse(req.body);
        return db.transaction(async (tx) => {
          const r = (
            await tx.query<any>(
              "SELECT * FROM hook_inbox WHERE provider=$1 AND event_id=$2 FOR UPDATE",
              [provider, id],
            )
          ).rows[0];
          if (!r) fail(404, "EVENT_NOT_FOUND");
          if (r.status !== "DEAD" || r.generation !== body.expectedGeneration)
            fail(409, "REPLAY_REQUIRES_CURRENT_DEAD_LETTER");
          await tx.query(
            "INSERT INTO hook_replays(id,provider,event_id,from_generation,to_generation,actor,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
            [
              uid("replay"),
              provider,
              id,
              r.generation,
              r.generation + 1,
              user.id,
              body.reason,
            ],
          );
          await tx.query(
            "UPDATE hook_inbox SET status='PENDING',generation=generation+1,attempts=0,last_error=NULL WHERE provider=$1 AND event_id=$2",
            [provider, id],
          );
          return { queued: true, generation: r.generation + 1 };
        });
      },
    },
    {
      method: "GET",
      path: "benchmark",
      roles: ["OPS", "VIEWER"],
      handle: async () => {
        const file = path.join(root, "docs/evidence/rejection-benchmark.json");
        return fs.existsSync(file)
          ? JSON.parse(fs.readFileSync(file, "utf8"))
          : { executed: false };
      },
    },
    {
      method: "POST",
      path: "simulator",
      roles: ["OPS"],
      handle: async ({ req }) => {
        if (!simulator) fail(404, "SIMULATOR_DISABLED");
        const body = z
          .object({
            provider: providerSchema,
            scenario: z.enum(["VALID", "FORGED", "EXPIRED"]),
            event: eventSchema,
          })
          .strict()
          .parse(req.body);
        const timestamp = String(
            now() - (body.scenario === "EXPIRED" ? 301 : 0),
          ),
          raw = JSON.stringify(body.event),
          key = keys.get(body.provider)?.get("current");
        if (!key) return fail(404, "SIMULATOR_PROVIDER_DISABLED");
        return {
          provider: body.provider,
          raw,
          timestamp,
          keyId: "current",
          signature:
            body.scenario === "FORGED"
              ? "v1=" + "0".repeat(64)
              : sign(Buffer.from(raw), timestamp, key),
          boundary:
            "Signed synthetic fixture only; no secret is returned and no arbitrary URL is contacted.",
        };
      },
    },
  ];
  const web = await runtime({
    db,
    root,
    slug: "hookguard",
    users: [
      { id: "sam", name: "Sam Divin", role: "OPS" },
      { id: "ines", name: "Inès Keza", role: "VIEWER" },
    ],
    routes,
    ingress: (app) => {
      app.post(
        "/api/hooks/:provider",
        (req, res, next) => {
          if (
            req.get("Content-Encoding") &&
            req.get("Content-Encoding") !== "identity"
          ) {
            res.status(415).json({ error: "CONTENT_ENCODING_UNSUPPORTED" });
            return;
          }
          if (!req.is("application/json")) {
            res.status(415).json({ error: "JSON_REQUIRED" });
            return;
          }
          next();
        },
        express.raw({ type: () => true, limit: "16kb", inflate: false }),
        async (req, res) => {
          const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
          const started = performance.now(),
            headers = {
              timestamp: req.get("X-Hook-Timestamp"),
              signature: req.get("X-Hook-Signature"),
              keyId: req.get("X-Hook-Key-Id"),
            };
          const decision = verify(
            raw,
            req.params.provider,
            headers,
            keys,
            now(),
          );
          res.setHeader(
            "Server-Timing",
            "hook-auth;dur=" + (performance.now() - started).toFixed(4),
          );
          if (!decision.ok) {
            res
              .status(decision.reason === "PROVIDER" ? 404 : 401)
              .json({ error: "HOOK_AUTHENTICATION_FAILED" });
            return;
          }
          try {
            res
              .status(202)
              .json(await accept(raw, req.params.provider, headers));
          } catch (e) {
            if (e instanceof DomainError)
              res.status(e.status).json({ error: e.code });
            else if (e instanceof ZodError)
              res.status(400).json({ error: "EVENT_SCHEMA_REJECTED" });
            else res.status(500).json({ error: "INGRESS_STORAGE_ERROR" });
          }
        },
      );
      app.use(
        (
          e: any,
          _q: express.Request,
          res: express.Response,
          next: express.NextFunction,
        ) => {
          if (!e) return next();
          res
            .status(e.status === 413 ? 413 : 400)
            .json({ error: e.status === 413 ? "BODY_LIMIT" : "BODY_REJECTED" });
        },
      );
    },
  });
  return {
    ...web,
    db,
    keys,
    pipeline,
    accept,
    dispose: async () => {
      await pipeline.dispose();
      await web.dispose();
    },
  };
}
