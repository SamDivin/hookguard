# Verification record

## Executed locally

- 21 portable Vitest tests passed: 6 signature-contract unit tests + 15 API/worker tests. The latter run with PGlite/manual SQL.
- The same 15 API/worker tests passed with PostgreSQL **17.12** and Redis **8.0.2** using actual BullMQ jobs. Tests create/drop an isolated database and clean test queues.
- Independent clean `npm ci`, `npm run typecheck`, `npm run build` passed. `npm audit` reported 0 findings; see [raw audit](DEPENDENCY_AUDIT.json).
- Chromium: **17 checks passed**. Real HTTP forged/expired rejection, accepted/dedup delivery, three-attempt dead letter, prerequisites, generation-aware replay, byte/digest-verified export and observer permissions.
- axe-core 4.13.0 A/AA checks: 0 violations in sign-in, recovered operator and observer; **1 incomplete per state**. Automated checks are not full manual accessibility testing.
- 0 browser page errors / CSP errors; sign-in/operator/observer layouts fit 360px without document overflow or clipped headings.
- Workbench: **39 HTTP checks** across 38 implemented apps; 4 LRU disposal/remount lifecycle checks.

[Browser evidence](evidence/browser-verification.json) · [HTTP evidence](evidence/workbench-http.json) · [Recovered envelope](evidence/replayed-event.json).

## Rejection benchmark
