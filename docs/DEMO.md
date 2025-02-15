# Guided demo

1. Run and open `/apps/hookguard/`, sign in as `sam` with the configured demo password.
2. Send forged then expired fixtures. Observe real HTTP 401 responses and an empty accepted inbox.
3. Send a valid funded event. It is PENDING after 202. Repeat the exact delivery: one inbox row, `duplicate: true`.
4. Dispatch. The unique effect and one APPLIED attempt appear.
5. Send an out-of-order settlement, then dispatch. Three failed attempts end in DEAD / SEQUENCE_GAP.
6. Commit the synthetic missing predecessors. The original dead letter remains DEAD.
7. Supply a replay reason and replay it, then dispatch. Generation 2 becomes PROCESSED while all three generation-1 failures remain.
