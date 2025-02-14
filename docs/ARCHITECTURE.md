# Architecture

I treat provider delivery as untrusted input and SQL acceptance as the durable recovery boundary. This is a single-service synthetic gateway, not a distributed payment platform.

## Request and execution boundaries

1. Nest starts with built-in body parsing disabled. Hook ingress is registered before the ordinary 32 KiB operator JSON parser.
2. Reject non-JSON media types and content encoding; retain up to 16 KiB of original bytes.
3. Resolve the provider and key identifier, validate strict timestamp/signature grammar and inclusive ±300-second freshness, then compare HMAC digests in constant time. This step emits `Server-Timing: hook-auth`; it excludes body receipt and persistence.
4. Decode UTF-8 strictly, parse JSON and validate the exact event schema. Serialize acceptance per provider row for dedup race safety. Store the raw base64, digest, parsed payload, signed timestamp and key ID in one SQL transaction before returning 202. This coarse provider lock is a correctness-first throughput tradeoff.
5. A one-second scanner selects up to 100 oldest pending/retrying rows. BullMQ uses `provider + SHA256(eventId) + generation` job IDs, three attempts, exponential backoff and retained job evidence. The manual preview executes equivalent SQL attempts on operator dispatch without pretending to run Redis.
