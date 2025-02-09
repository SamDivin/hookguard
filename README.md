# HookGuard

### Authenticate the bytes. Preserve the intent.

I built HookGuard to make a webhook's two distinct guarantees explicit: **HTTP 202 means the authenticated envelope is durably stored; it does not mean its business effect has applied.** A provider-scoped inbox, ordered conditional projection and evidence-preserving recovery console keep those guarantees separate.

Personal owner: `SamDivin`; planned public visibility within the Hybrid portfolio, no organizations. **Month 38 / February 2025 curriculum slot**, implemented retrospectively. This is a synthetic integration-security project, not a live financial gateway.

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
