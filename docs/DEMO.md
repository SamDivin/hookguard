# Guided demo

1. Run and open `/apps/hookguard/`, sign in as `sam` with the configured demo password.
2. Send forged then expired fixtures. Observe real HTTP 401 responses and an empty accepted inbox.
3. Send a valid funded event. It is PENDING after 202. Repeat the exact delivery: one inbox row, `duplicate: true`.
4. Dispatch. The unique effect and one APPLIED attempt appear.
5. Send an out-of-order settlement, then dispatch. Three failed attempts end in DEAD / SEQUENCE_GAP.
6. Commit the synthetic missing predecessors. The original dead letter remains DEAD.
7. Supply a replay reason and replay it, then dispatch. Generation 2 becomes PROCESSED while all three generation-1 failures remain.
8. Export event evidence. Verify `SHA256(base64decode(raw_base64)) == digest` and a single SETTLED effect.
9. Sign in as `ines`. Evidence remains inspectable; no simulation/dispatch/replay control is offered, and server roles independently reject mutations.

The browser walkthrough was executed in Chromium, not mocked as screenshots. [Full captured workspace](media/full-workspace.webp) · [Recorded recovered event](evidence/replayed-event.json). Timestamps in captured artifacts reflect the execution host clock, not historical curriculum activity.
