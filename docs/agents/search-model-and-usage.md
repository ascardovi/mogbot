# Search, model and usage

- **Search.** In Agents mode the sidebar's top field searches conversations
  (⌘F focuses it; ⌘K stays the palette, and the palette's "Search agent
  conversations" does the same). With no sidebar to hold it (compact width, or
  the rail collapsed) it opens over the chat instead. It scans every agent's
  `messages.jsonl` directly, with no index: every word must appear, case is
  ignored, newest first, at most 50 hits (`src-tauri/src/agents/search.rs`).
  Results replace the list, grouped by agent. Enter opens the first hit;
  opening one loads older history if needed, expands a collapsed agent-to-agent
  thread that holds it, centres the line, and puts focus in the composer; the
  opened hit stays marked. Snippets are re-cut on the frontend to start a few
  words before the match, so it survives the sidebar's two-line clamp. Esc
  anywhere in Agents mode clears it.
- **Messages.** Agent replies are prose on the canvas; your messages are
  bubbles. Hover or focus shows Copy and the time (the exact time is its
  tooltip); Copy isn't a Tab stop, but a clicked message takes focus and ⌘C
  copies it. The newest error, with nothing said since, offers Retry (sends
  your last message again whole: words, quotes and files, re-copied from the
  agent's home) and, for an expired login, "Sign in to Claude Code" (the same
  `claude auth login` terminal the dashboard uses). A usage limit with a known
  reset also offers "Retry at 3:00 PM": a one-time check-in at the reset whose
  note carries what you asked; once it exists the line says "Retries at …".
  "Set up Claude Code" (no Claude Code yet) runs the install terminal, then
  sign-in, and the composer unlocks when the overview says it's there.
- **Routines' model.** The same menu says what routines run on, and changes
  it: Automatic (Haiku while the agent is on the default model, otherwise its
  own model), Same as its chats, or a model. A routine fires again and again,
  usually long after the last turn (so nothing is cached either way), and
  mostly checks things, so this is where a cheaper model saves the most.
  Haiku is Claude Code's: a Codex agent's routines run on its own model
  (Same as its chats) unless one of Codex's models is picked, because which
  of Codex's models is cheaper is not something Codex says. Moving an agent
  to another engine resets the setting along with its model.
  One-time check-ins, including "Retry at", run on the agent's own model
  (`store::Agent::routine_model`).
- **Model.** Said by what it's for — Default / Smartest / Balanced /
  Fastest — with Claude Code's own name (Opus / Sonnet / Haiku) in small
  text beside it; passed as `--model` from the next turn. Set it when creating
  the agent (it starts on the default for its engine, Settings → Agents),
  in the editor, or at the foot of the chat header's … menu, which
  also names the engine. The header itself shows who the agent is, never
  what it's doing or the engine. Only Claude Code's own aliases are accepted, and the backend
  enforces that too. Default means no `--model`, so whatever Claude Code
  defaults to.
- **Effort.** How hard its conversation turns think: Default, Low,
  Medium or High (`store::EFFORTS`, the three both engines take), in the
  same … menu and on the phone's Agent controls. Claude Code gets
  `--effort <level>` (2.1.319 also takes `xhigh` and `max`); `codex exec`
  gets `-c model_reasoning_effort="<level>"`; the app-server gets `effort` on
  `turn/start` (0.166's schema: "this turn and subsequent turns", so going
  back to the default leaves a Codex thread on the level it last had until
  it starts a new session). Routines don't take it: they mostly check, on a
  cheaper model that may not offer the same levels. A change to the model or
  effort, like an engine move, leaves one Note in the chat ("Now on Opus ·
  High from its next message").
- **Usage.** Each turn's final stream-json `result` event adds its token counts,
  `total_cost_usd` and `duration_ms` to the agent, all time and per day for the
  last 7 days (`src-tauri/src/agents/usage.rs`). Nothing is estimated: a turn
  that reports no cost adds tokens only, and a period containing one shows no
  dollar figure at all. The editor shows "This week" and "All time".
