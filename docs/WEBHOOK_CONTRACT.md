# Webhook contract

## Public ingress

`POST /apps/hookguard/api/hooks/:provider`, with `provider` = `momo-sim` or `bank-sim`.

| Header | Accepted value |
|---|---|
| `Content-Type` | `application/json` |
| `Content-Encoding` | absent or `identity`; no transparent decompression |
| `X-Hook-Timestamp` | exactly ten decimal digits, epoch seconds |
| `X-Hook-Key-Id` | `current` or configured `previous` |
| `X-Hook-Signature` | `v1=` followed by exactly 64 lowercase hex digits |

Compute `HMAC-SHA256(secret, ASCII(timestamp) || '.' || originalBodyBytes)`. Timestamp difference is inclusive ±300 seconds. Header ambiguity, noncanonical timestamps or malformed digests are rejected. Freshness uses host wall time; operate with monitored time synchronization.

The raw body is capped at 16 KiB before authentication. JSON must be UTF-8. The exact contract is:

```json
{"eventId":"evt-001","reference":"demo-transfer-001","sequence":1,"state":"FUNDED","amount":125000,"currency":"RWF"}
```

Unknown keys are rejected. Event IDs: 1–80 letters/digits/underscore/hyphen; references: 3–80 same characters; sequence integer 1–100000; amount whole RWF integer 1–1000000000; state `FUNDED | DISPATCHED | SETTLED | FAILED`; currency exactly `RWF`.

## Acknowledgements

- **202**: authenticated schema-valid envelope committed, or the same provider/event/digest already exists. Response includes `duplicate`, `status`, `generation`; not a business completion receipt.
- **400**: authenticated invalid JSON/schema, or malformed body transport.
- **401**: signature, timestamp or signing-key failure. Uniform authentication error; no SQL acceptance.
- **404**: unknown provider.
- **409**: provider/event identity already owns different original bytes. Even whitespace changes count.
- **413**: raw body exceeds 16 KiB.
- **415**: unsupported content type/encoding.
- **500**: storage failure; no successful durability acknowledgement.

Dedup persists beyond the timestamp window, but every redelivery must authenticate freshly. Original `signed_at`/key ID remain those of the first accepted envelope. Replay does not authenticate an old timestamp again: it is an authorized recovery decision over already accepted evidence, not a fresh public delivery.

## Rotation

`HOOK_MOMO_SECRET`, `HOOK_BANK_SECRET` each accept independently generated 32–64 byte hex secrets. Optional `_PREVIOUS` variants enable the `previous` key identifier. A missing production current key fails startup. Never reuse demo keys in an external environment. This is explicit two-slot rotation, not managed key lifecycle automation. Coordinate provider key identifiers carefully; alias changes require a deployment/overlap plan.

## Operator API

Demo session `POST /api/session`, workspace `GET /api/workspace`, evidence `GET /api/events/:provider/:id`, dispatch `POST /api/dispatch`, and replay `POST /api/events/:provider/:id/replay` are under the same application base path. Operator mutations require an authenticated OPS session and runtime origin/intent checks. Replay body:

```json
{"expectedGeneration":1,"reason":"Missing predecessor events have now been committed."}
```

Stale generation or non-dead status returns 409. VIEWER has evidence-only access. The demo signing endpoint accepts strict synthetic fields and no target URL; it is disabled in production unless explicitly opted in. It is a signing capability and must not be enabled against real provider keys.
