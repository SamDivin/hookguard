# Operations and recovery runbook

## Start safely

Use disposable synthetic data and independent secrets. `npm ci && npm run build && npm start` is the portable manual preview. Configure real `DATABASE_URL`, `REDIS_URL`, provider keys and a unique `HOOK_QUEUE_NAMESPACE` for the actual queue path. Never enable the signing simulator with external provider credentials. Synchronize clocks and monitor skew before interpreting timestamp failures.

## A provider sees rejection

- 401: confirm exact raw bytes, timestamp grammar/skew, provider/key ID and signature prefix/case. Never log secret keys or “fix” failures by disabling authentication.
