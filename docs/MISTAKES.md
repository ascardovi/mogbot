# Mistakes

Traps that have caught us more than once, with the rule that avoids them. Add one when a bug's cause could happen again somewhere else.

- **Automatic fixes on safety code.** `cargo clippy --fix` removed early returns from the "is this sending data out?" check, so an upload could run without asking. Rule: an automatic fix counts as done only after the full Rust tests pass, and the run that checks it is never cancelled.
- **Tests nobody runs.** The whole-conversation tests existed but no CI job ran them; 5 of 48 were failing on v1.1.7, one of them a real bug. Rule: a test suite that isn't in CI doesn't exist.
- **State kept per agent that belongs to one conversation.** Replies, quotes and just-sent messages leaked into other conversations of the same agent. Rule: anything about a conversation is keyed by that conversation.
- **Writing the chat line before queuing the work.** A message the app died between writing and queuing was shown as sent and never answered. Rule: what the user sees as done must be recoverable from disk at the next launch.
- **Request ids built from process ids.** The fake engine's ids repeated over hours, so real repeats and new requests looked the same. Rule: ids that must be unique are random, never derived from a pid or a counter that restarts.
