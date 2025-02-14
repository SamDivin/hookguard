# Architecture decisions

## 001 — Raw bytes before domain parsing

**Decision:** Own the ingress ordering rather than trust a parsed JSON object. Disable Nest body parsing, install bounded raw hook middleware first, and authenticate the exact bytes.

**Why:** Equivalent JSON objects can have different byte representations; reserialization would change the signed message. Strict UTF-8/schema validation follows authentication. Raw-body receipt is excluded from verifier timing and still needs upstream resource limits.

## 002 — SQL acceptance, queue execution

**Decision:** Persist before acknowledging. Dispatch pending SQL intent through deterministic generation-bound BullMQ jobs.

**Why:** A successful hook cannot depend on the worker currently being online. The queue remains useful for asynchronous bounded retries without becoming the only record of accepted intent. This is an inbox plus scanner, not an atomic SQL/Redis commit. Retained queue state needs operational reconciliation and retention policy.

## 003 — Recovery creates a generation

**Decision:** Replay requires current dead status/generation, records actor/reason, preserves immutable envelope/attempts and allocates a new generation.

**Why:** Reusing a failed job ID or overwriting its history obscures operator intent. Generation checks make late old jobs harmless. Repeated replay remains privileged action; deployment needs an external audit/approval policy.

## 004 — Report measured scope, not a universal latency claim

**Decision:** Report warmed verifier and loopback HTTP samples separately, including p99, maximum and count ≥5ms.
