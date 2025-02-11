# Architecture decisions

## 001 — Raw bytes before domain parsing

**Decision:** Own the ingress ordering rather than trust a parsed JSON object. Disable Nest body parsing, install bounded raw hook middleware first, and authenticate the exact bytes.

**Why:** Equivalent JSON objects can have different byte representations; reserialization would change the signed message. Strict UTF-8/schema validation follows authentication. Raw-body receipt is excluded from verifier timing and still needs upstream resource limits.
