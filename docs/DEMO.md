# Guided demo

1. Run and open `/apps/hookguard/`, sign in as `sam` with the configured demo password.
2. Send forged then expired fixtures. Observe real HTTP 401 responses and an empty accepted inbox.
3. Send a valid funded event. It is PENDING after 202. Repeat the exact delivery: one inbox row, `duplicate: true`.
4. Dispatch. The unique effect and one APPLIED attempt appear.
