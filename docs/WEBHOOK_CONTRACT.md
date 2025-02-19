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
