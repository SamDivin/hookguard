# Architecture decisions

## 001 — Raw bytes before domain parsing

**Decision:** Own the ingress ordering rather than trust a parsed JSON object. Disable Nest body parsing, install bounded raw hook middleware first, and authenticate the exact bytes.

**Why:** Equivalent JSON objects can have different byte representations; reserialization would change the signed message. Strict UTF-8/schema validation follows authentication. Raw-body receipt is excluded from verifier timing and still needs upstream resource limits.

## 002 — SQL acceptance, queue execution

**Decision:** Persist before acknowledging. Dispatch pending SQL intent through deterministic generation-bound BullMQ jobs.

**Why:** A successful hook cannot depend on the worker currently being online. The queue remains useful for asynchronous bounded retries without becoming the only record of accepted intent. This is an inbox plus scanner, not an atomic SQL/Redis commit. Retained queue state needs operational reconciliation and retention policy.

## 003 — Recovery creates a generation
