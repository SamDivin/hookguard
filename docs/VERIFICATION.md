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

Maximum accepted raw body size: **16384 bytes**. Per category: verifier 2000 warmups + 10000 measured calls; sequential loopback HTTP 50 warmups + 400 measured requests. Node v20.20.2 on Intel(R) Xeon(R) Processor @ 2.60GHz / linux. No concurrent load, public network or production infrastructure.

| Boundary | Forged | Expired |
|---|---:|---:|
| Verifier p99 (ms) | 0.043569 | 0.000754 |
| HTTP p95 (ms) | 1.683132 | 2.439819 |
| HTTP p99 (ms) | 5.133314 | 7.143954 |
| HTTP maximum (ms) | 9.005109 | 14.510693 |
| HTTP samples ≥5ms | 6 / 400 | 8 / 400 |

**Verdict:** warmed verifier p99 is below 5ms in this run; **the strict all-requests-under-5ms HTTP criterion is unmet**. Even the server timing samples include one forged-path scheduling tail above 5ms. The pure verifier timing excludes receipt, parsing, SQL and network. The HTTP timing includes the loopback client/server path; neither proves a production SLO. [Complete report](evidence/rejection-benchmark.json).

## Not executed / not claimed

Application Docker Compose stack, deployment/load test, real provider contract, hostile production traffic, external money movement, compliance/security certification and restricted database-role verification are not claimed. CI is configured with PostgreSQL/Redis containers; **remote result must be tied to the actual GitHub run and commit**. Browser tests are local workbench tests, not CI browser coverage. Recorded timing is not a hard-real-time guarantee.
