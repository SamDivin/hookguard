# HookGuard

**Repository:** [SamDivin/hookguard](https://github.com/SamDivin/hookguard) · **Public**

### Authenticate the bytes. Preserve the intent.

I built HookGuard to make a webhook's two distinct guarantees explicit: **HTTP 202 means the authenticated envelope is durably stored; it does not mean its business effect has applied.** A provider-scoped inbox, ordered conditional projection and evidence-preserving recovery console keep those guarantees separate.

Personal owner: `SamDivin`; **public repository** within the Hybrid portfolio, no organizations. [Publication record](docs/PUBLICATION.md). **Month 38 / February 2025 curriculum slot**, implemented retrospectively. This is a synthetic integration-security project, not a live financial gateway.

![HookGuard operator console after an evidence-preserving dead-letter replay](docs/media/workspace.webp)

**[Architecture](docs/ARCHITECTURE.md) · [Signature contract](docs/WEBHOOK_CONTRACT.md) · [Verification](docs/VERIFICATION.md) · [Threat model](docs/THREAT_MODEL.md) · [Recovery runbook](docs/RUNBOOK.md) · [Demo walkthrough](docs/DEMO.md)**

## The engineering decisions

- **Authenticate original bytes.** HMAC-SHA256 of `timestamp + "." + raw body`, a strict header grammar, constant-time digest comparison, provider/key isolation and an inclusive ±300-second replay window. Authentication runs before JSON decoding and SQL; compressed bodies are rejected, raw input capped at 16 KiB.
- **Commit before acknowledging.** `(provider, event_id)` owns one raw SHA-256 digest. Identical authenticated redelivery returns 202; changed bytes under the same identity return 409. An accepted envelope survives worker recreation.
- **Separate execution from acceptance.** PostgreSQL is the durable intent source. A scanner publishes generation-bound deterministic BullMQ jobs; Redis is transport, not acceptance truth. The dependency-light preview identifies itself as a manual SQL runner—not BullMQ.
- **Apply conditional effects once locally.** Row locks and a unique provider/event effect protect the synthetic projection. Missing sequence, changed principal or illegal state retries into a SQL dead letter. Lost worker acknowledgement does not duplicate a committed effect.
- **Recover without rewriting history.** OPS-only replay requires the current dead-letter generation and a reason. A new generation preserves original bytes, previous attempts and the replay actor. VIEWER can inspect/export, never simulate or recover.

```mermaid
flowchart LR
  P[Untrusted provider] --> R[16 KiB raw ingress]
  R --> A[Timestamp + exact-byte HMAC]
  A --> I[(Durable SQL inbox)]
  I -->|HTTP 202| P
  I --> S[Recovery scanner]
  S --> Q[BullMQ / Redis]
  Q --> W[Conditional SQL worker]
  W --> E[(Unique local effect)]
  W --> D[SQL dead letter + attempts]
  O[Operator + reason] -->|new generation| D
  D --> I
```

## Run locally

```bash
npm ci
npm run build
npm start
# http://localhost:4038/apps/hookguard/
```

The default development preview uses **PGlite and an explicitly manual SQL dispatcher** with ephemeral provider keys. Sign in as `sam` (OPS) or `ines` (VIEWER), password `demo-progress2023`. Do not expose shared demo credentials publicly.

For actual PostgreSQL + Redis/BullMQ, provide `DATABASE_URL` and `REDIS_URL`; the worker scans committed intent every second. For the supplied local Compose topology:

```bash
cp .env.example .env
# Set DEMO_PASSWORD and POSTGRES_PASSWORD; independently generate:
openssl rand -hex 32 # HOOK_MOMO_SECRET
openssl rand -hex 32 # HOOK_BANK_SECRET
# Put both values in .env (never commit it).
docker compose up --build
```

Application Compose execution is **not verified** here. Actual PostgreSQL 17.12 / Redis 8.0.2 execution is verified by the API tests; the CI workflow also defines service-container checks. Remote CI success must be checked on its actual commit/run, not inferred from local tests. Production requires explicit provider keys and explicit demo-auth opt-in; simulator is disabled by default there. The supplied Compose deliberately enables synthetic demo features and is **not a production deployment**.

## Verification, with timing boundaries

| Check | Recorded result |
|---|---|
| Portable tests | 21 passed: 6 signature + 15 API/worker specs |
| Actual PostgreSQL / Redis | Same 15 API/worker specs passed against PG 17.12 and Redis 8.0.2 |
| Chromium | 17 checks passed; real forged/expired HTTP, dedup, DLQ, replay and evidence export |
| Automated accessibility | 0 axe A/AA violations in 3 states; 1 incomplete check per state, not an accessibility certification |
| Browser robustness | 0 page/CSP errors; operator, observer and sign-in fit 360px without overflow |
| Production build / dependency audit | Independent `npm ci`, TypeScript and static Next build passed; 0 audit findings |
| Workbench | 39 HTTP checks passed across 38 implemented projects; LRU lifecycle checked separately |

With the **maximum allowed 16 KiB body**, verifier p99 was **0.043569 ms forged / 0.000754 ms expired**. Loopback HTTP p95 was **1.683132 / 2.439819 ms**, but full-HTTP maxima reached **14.510693 ms**. **The all-requests-under-5ms target was not met.** These are single-host diagnostics, not load or production guarantees. [Raw report and methodology](docs/evidence/rejection-benchmark.json).

```bash
npm run typecheck
npm test
ADMIN_DATABASE_URL=postgresql://user:password@localhost:5432/postgres \
TEST_REDIS_URL=redis://localhost:6379 npm run test:postgres
npm run benchmark
npm run build
npm audit --audit-level=moderate
```

`test:postgres` creates/drops an isolated database; use a disposable test administrator. The benchmark regenerates local timing evidence; expect different scheduling tails on another host.

## Scope I deliberately keep narrow

No real provider integration, external funds, FX, bank settlement, compliance approval or production SLO claim. The synthetic `FUNDED → DISPATCHED → SETTLED | FAILED` projection is not a general webhook adapter or a deployed RemitState connection. This project demonstrates **at-most-one local SQL effect**, not exactly-once delivery across external systems. Schema-owner triggers resist ordinary DML edits, not privileged tampering; least-privilege roles, rate limits, retention and audited key management remain deployment work.

Built with TypeScript, NestJS over Express, Next.js, PostgreSQL/PGlite, BullMQ and Redis. [Repository map](docs/ARCHITECTURE.md#repository-map) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md). Public visibility does not itself grant a license.
