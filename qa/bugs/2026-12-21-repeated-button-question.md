# An agent repeats its button question as plain text

- **Seen:** every turn that asked a question with buttons, since commit `778503823` (17 Nov 2026). Found by the whole-conversation test `blocks`, failing 3 of 3 on v1.1.7.
- **Cause:** the progress lines a turn writes before it goes on working stopped being folded into the timeline, so the question's text was also kept as a chat bubble above the buttons.
- **Fix:** `src-tauri/src/agents/runner/turn.rs`, fork branch `lab/changes` (`b218ae60a`). PR not opened yet.
- **Test:** `examples/agents_fake` scenario `blocks`: 0 of 3 before, 3 of 3 after.
- **Released in:** not yet.
