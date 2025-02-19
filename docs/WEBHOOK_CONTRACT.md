# Webhook contract

## Public ingress

`POST /apps/hookguard/api/hooks/:provider`, with `provider` = `momo-sim` or `bank-sim`.

| Header | Accepted value |
|---|---|
| `Content-Type` | `application/json` |
| `Content-Encoding` | absent or `identity`; no transparent decompression |
| `X-Hook-Timestamp` | exactly ten decimal digits, epoch seconds |
| `X-Hook-Key-Id` | `current` or configured `previous` |
