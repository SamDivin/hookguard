# Operations and recovery runbook

## Start safely

Use disposable synthetic data and independent secrets. `npm ci && npm run build && npm start` is the portable manual preview. Configure real `DATABASE_URL`, `REDIS_URL`, provider keys and a unique `HOOK_QUEUE_NAMESPACE` for the actual queue path. Never enable the signing simulator with external provider credentials. Synchronize clocks and monitor skew before interpreting timestamp failures.

## A provider sees rejection

- 401: confirm exact raw bytes, timestamp grammar/skew, provider/key ID and signature prefix/case. Never log secret keys or “fix” failures by disabling authentication.
- 409: preserve both provider payloads externally; identify which event ID was reused. Do not edit the accepted inbox envelope.
- 413/415: check contracted payload size/media type and remove compression; do not silently inflate/reencode a signed body.
- 500: inspect DB availability. A successful 202 is the durability boundary; failure is not a successful receipt.

## Accepted but pending

Check workspace worker mode. In portable mode, dispatch is explicit; in Redis mode a one-second scanner publishes committed intent. Inspect SQL status and queue/worker faults. SQL pending intent survives worker recreation, as tested. Queue retention is deliberate for inspection; plan pruning and reconciliation before long-lived use.

If Redis job state is lost or inconsistent, quiesce the scanner/worker, snapshot SQL plus available queue evidence and reconcile by provider/event/generation. An already-PROCESSED SQL event must never be reset just to repair a queue receipt. If an exhausted Redis job still corresponds to SQL PENDING/RETRYING after an infrastructure fault, this demo has no automatic repair endpoint: recover operationally under review, or implement a reconciler. Do not claim every datastore failure is self-healing.

## Dead-letter recovery

1. Inspect original envelope/digest, state, attempts, reason and current generation. Export event evidence first.
2. Resolve the cause: missing predecessors, incompatible state or incorrect principal. Do not mutate the envelope to make it pass.
3. Authenticate as OPS. Supply current `expectedGeneration` and a meaningful reason. A stale request returns 409.
4. Replay commits a new generation; it does not force an effect. Dispatch/scan, then inspect the new attempts and final state.
5. Verify one effect exists. Original failures and replay actor/reason must remain visible. Old-generation queue jobs must have no effect.

The UI's “Commit missing predecessors” action is only a synthetic fixture helper. Never manufacture upstream events in a real integration to conceal gaps.

## Key rotation

Generate independent keys outside source control. Provision current/previous slots, coordinate key IDs and overlap with the provider, monitor failures, then remove the retired key after the agreed window. Ephemeral development keys change at restart; they are not durable external credentials.

## Evidence and shutdown

Export evidence with read authorization, keep it free of real personal data, then stop the service gracefully so workers and database clients close. The checked-in SQL owner model is not a production privilege design. Retention, rate limiting, metrics/alerts, secrets management and authenticated operations require deployment-specific implementation.
