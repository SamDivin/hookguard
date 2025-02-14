# Architecture

I treat provider delivery as untrusted input and SQL acceptance as the durable recovery boundary. This is a single-service synthetic gateway, not a distributed payment platform.

## Request and execution boundaries

1. Nest starts with built-in body parsing disabled. Hook ingress is registered before the ordinary 32 KiB operator JSON parser.
2. Reject non-JSON media types and content encoding; retain up to 16 KiB of original bytes.
3. Resolve the provider and key identifier, validate strict timestamp/signature grammar and inclusive ±300-second freshness, then compare HMAC digests in constant time. This step emits `Server-Timing: hook-auth`; it excludes body receipt and persistence.
4. Decode UTF-8 strictly, parse JSON and validate the exact event schema. Serialize acceptance per provider row for dedup race safety. Store the raw base64, digest, parsed payload, signed timestamp and key ID in one SQL transaction before returning 202. This coarse provider lock is a correctness-first throughput tradeoff.
5. A one-second scanner selects up to 100 oldest pending/retrying rows. BullMQ uses `provider + SHA256(eventId) + generation` job IDs, three attempts, exponential backoff and retained job evidence. The manual preview executes equivalent SQL attempts on operator dispatch without pretending to run Redis.
6. Worker locks the inbox row and projection stream, rejects stale jobs/generations, verifies the next sequence, immutable principal and legal state. Effect, stream advance, attempt log and processed marker commit atomically. Failed business checks roll back that transaction, then commit the retry/dead decision separately.
7. Replay locks the current dead letter, checks expected generation and inserts an actor/reason record before resetting its working state into a new generation. Old jobs cannot act on the new generation.

## SQL model

| Table | Responsibility |
|---|---|
| `hook_providers` | Configured synthetic namespace and acceptance lock |
| `hook_inbox` | Durable immutable envelope + mutable processing status/generation |
| `hook_streams` | Current conditional state by provider/reference |
| `hook_effects` | Unique provider/event local business effect |
| `hook_attempts` | Immutable per-generation execution evidence |
| `hook_replays` | Immutable actor/reason generation transitions |
| `users`, `sessions` | Demo OPS/VIEWER identity and sessions |

The schema owner can disable triggers. No restricted application DB role, RLS or administrator-resistant append-only store is claimed.

## Recovery semantics

The SQL inbox survives a worker not being started. A recreated pipeline can rediscover accepted pending intent. Deterministic job IDs avoid repeat publication while jobs remain retained. Queue metadata is not part of the SQL transaction; loss/corruption of Redis job state requires SQL/queue reconciliation, documented in the runbook. This is not a proof against every scheduler, network or datastore failure. Failed jobs are retained; operators replay through SQL, not ad hoc queue retries.

## Repository map

- `src/shared/signature.ts`: byte-level signature verifier and test fixture signer.
- `src/server/service.ts`: raw ingress, strict event contract, operator authorization/replay API.
- `src/server/pipeline.ts`: SQL effect processor, BullMQ execution and manual preview.
- `src/server/runtime.ts`: Nest adapter, demo sessions, CSP and static web serving.
- `src/server/database.ts`, `db/schema.sql`: PostgreSQL/PGlite adapter and invariants.
- `app/`: responsive operator and observer UI.
- `tests/`: 6 cryptographic contract tests and 15 reusable API/infrastructure specs.
- `scripts/benchmark.ts`: scoped verifier vs real loopback HTTP rejection measurement.
- `docs/evidence/`: recorded benchmark, browser evidence and exported recovered envelope.

[Decision records](ADR.md) · [Contract](WEBHOOK_CONTRACT.md) · [Threats](THREAT_MODEL.md)
