# Threat model and security boundary

**Assets:** provider-key material, original accepted bytes, dedup identity, local state/effect correctness, recovery authority and attempt evidence.

| Threat | Implemented control | Remaining boundary |
|---|---|---|
| Forged payload | Exact-byte HMAC-SHA256, fixed-format digest, constant-time compare | Compromised provider secret can forge events |
| Captured delivery replay | Strict ±300s timestamp + durable provider/event identity | Clock correctness; key exposure; fresh malicious IDs require business controls |
| Parse/serialization confusion | Raw parser first, strict UTF-8, authenticate before parse | JSON semantic compatibility must be contracted with a real provider |
| Identity collision | Provider-scoped primary key + raw digest conflict | Provider IDs must actually be unique and stable |
| Out-of-order or state rewrite | Stream lock, next sequence, principal/currency and transition checks | Synthetic sequence contract is not a real provider contract |
| Double effect after lost ack | Atomic effect/processed transaction + unique provider/event effect | No exactly-once guarantee over external side effects |
| Replay abuse | OPS role, expected generation, reason and immutable audit | Shared demo identity is not enterprise identity or approval |
| Viewer escalation / CSRF | Server roles, bearer/cookie sessions, origin/intent checks | Needs real identity, TLS/proxy and deployment review |
| Decompression/body exhaustion | 16 KiB cap, reject compression before raw parsing | No implemented per-provider/IP rate limiter or upstream DDoS defense |
