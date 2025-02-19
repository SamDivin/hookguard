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
| Operator-triggered SSRF | Simulator has no arbitrary URL; UI sends only to this application | Signing fixture is a privileged capability; keep disabled with real keys |
| Evidence tampering | Ordinary-DML-rejecting triggers, immutable envelopes/effects/attempts | Schema owner/admin can bypass triggers; no least-privilege role claim |
| Sensitive payload exposure | Synthetic fields only; no real customer data | Production retention, encryption, redaction/access logging not implemented |

Not penetration-tested, audited or certified. No external financial integration or compliance claim. Demo passwords are intentionally public; environment secret values must never be committed. Report security issues privately through the repository owner's available private channel, not public dumps of secrets.
