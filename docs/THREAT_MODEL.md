# Threat model and security boundary

**Assets:** provider-key material, original accepted bytes, dedup identity, local state/effect correctness, recovery authority and attempt evidence.

| Threat | Implemented control | Remaining boundary |
|---|---|---|
| Forged payload | Exact-byte HMAC-SHA256, fixed-format digest, constant-time compare | Compromised provider secret can forge events |
| Captured delivery replay | Strict ±300s timestamp + durable provider/event identity | Clock correctness; key exposure; fresh malicious IDs require business controls |
| Parse/serialization confusion | Raw parser first, strict UTF-8, authenticate before parse | JSON semantic compatibility must be contracted with a real provider |
| Identity collision | Provider-scoped primary key + raw digest conflict | Provider IDs must actually be unique and stable |
