# A message sent just before the app dies is never answered

- **Seen:** the long unattended run, kills mode: 10 times in about 160 kills, on v1.1.7 and on the new code.
- **Cause:** `agents_send` writes the message into the chat (`runner::record`) and only queues it (`enqueue_user_in`, which saves `inbox.json`) after a few more steps. Dying in between left a line nobody answered and nothing flagged; recovery at launch only reads the inbox and the turn mark.
- **Fix:** `src-tauri/src/agents/runner/sending.rs`: a note per send from just before its line is written until it is queued; recovery queues what a note names and no queue holds. Fork branch `lab/guardrails`.
- **Test:** `runner/sending_tests.rs`; the long run's kills mode.
- **Released in:** not yet.
