# Testing

- `cargo test --lib agents::`: store (including frozen compatibility
  fixtures in `agents/testdata/compat/`: every registry shape and message
  kind users have on disk must load, and a write must keep what a newer build
  added), process trees, share-path validation (traversal, symlinks), prompts framing, activity labels, MCP
  tool visibility, approval descriptions, import merge rules, memory parse and write-back (odd markdown included), the retry schedule and run settling, broker admission and the init check, memory-scaled slots.
- `cargo test --lib agents::rooms agents::runner::rooms_runner_tests`: who answers, mentions in replies, the turn and hop caps, a turn taking one place at a time, a room's Stop leaving the agent's own queue alone, the thread's card answers, the prompt's bounded and honest window, delete and leave, search.
- `pnpm vitest run src/lib/agentRooms.test.ts src/components/agents/RoomChat.test.tsx` and `node scripts/harness-capture.mjs agents-room`: the room view, composer mentions, Who should answer?, an approval in a room, the fold line, New room.
- `cargo test --lib agents::results`: share_result validation and size caps, files that must exist in the agent's own files (all or nothing), versioning and Ask for changes targets, one card per turn.
- `pnpm vitest run src/components/agents/AgentResult.test.tsx` and `mobile/__tests__/result.test.tsx`: the card on desk and phone, folding, Ask for changes.
- `cargo test --lib agents::templates` and `pnpm vitest run src/components/agents/AgentTemplates.test.tsx`: the catalogue, the Chief's section, `create_agent`'s schema, the dialog's fill-in and swap rules; `mobile/__tests__/start.node.test.ts`: the phone's list and create.
- `node scripts/harness-capture.mjs agents-first-win` / `agents-template-`: the starters and the gallery (`agents-ideas`, `agents-ideas-when`: team, brief and site typed; a document staged and New agent on Research, both from the gallery), first results (a team built, a document summarised), Inbox in the dialog with its connect line, and a Chief-made Inbox's first open.
- `node scripts/harness-capture.mjs agents-result`: v1, asking, v2, not verified, a copy's card with before/after.
- `pnpm vitest run src/lib/agents.test.ts`: chat grouping, dividers, ordering.
- `scripts/agents-fake-e2e.sh [scenario…]` (free, offline, deterministic,
  about two minutes, macOS, needs python3): whole agent turns against a **fake engine**.
  `src-tauri/examples/agents_fake/main.rs` drives the real runner, store,
  agent bridge, approval broker, wallet and MCP tools through the same
  Tauri commands the UI calls, with `scripts/fake-engine/fake_claude.py`
  first on PATH as `claude` (and, linked as `codex`, as Codex's
  app-server, or its `exec` driver under `SHIPSTUDIO_AGENTS_CODEX_EXEC`,
  which every scenario but `codex-app` sets; linked as `opencode`, as
  `opencode acp`). The `codex-app` scenario runs a Codex agent on the
  app-server: the schema check passing, a command that asks and runs on
  Allow, a bridge tool, the reply streamed, the thread resumed, a declined
  command that never runs with the steer telling the agent why, Stop on a
  hung turn, a failed turn and a crash each ending in a line, and a lost
  thread replaced. The `parity-claude`, `parity-codex-app`, `parity-codex-exec` and `parity-opencode` scenarios run the same checks on each: `show` served through the engine's own MCP config and kept, its receipt reaching the engine, words after an asking `show` in "What it did" (their draft withdrawn) and words before it in the chat; the same Bash card and Allow, or `asks: false` said for exec; Steady and Bold deciding through `mcp::decide`; a result card; `usage_overview`; tokens counted with no price the engine didn't report; two conversations each resuming its own session. The `opencode` scenario runs an OpenCode agent through
  it: a command that asks and runs on Allow, a bridge tool, the reply
  streamed, the session resumed, a denied command that never runs and the
  note after it, a crash and an error each ending in a line, a lost session
  replaced, and the bridge secret only in `session/new` (never argv, config
  or environment). `AGENTS_FAKE_REAL_OPENCODE=1 scripts/agents-fake-e2e.sh
  opencode-real` (not in the default run; network) does a turn on the real
  `opencode` on PATH, under the run's throwaway HOME, on OpenCode's free
  models: verified on 1.18.29, one card, the command ran, the reply came
  back and the next turn resumed the session. The fake speaks Claude Code's
  stream-json as observed on 2.1.318 (init with its permission mode,
  streamed text, tool_use / tool_result, `rate_limit_event`, `result` with
  usage), calls the bridge's tools for real with the turn's bearer secret
  from its `--mcp-config` file, asks through `--permission-prompt-tool`
  before a Bash call, keeps transcripts where `--resume` looks (and fails
  as Claude Code does when one is missing), and runs whatever script the
  message carries: the last `#fake [...]` line of its prompt (say, slow
  output, any bridge tool, Bash, Write, a rate-limit reading, the usage
  limit unless an account's token is set, sleep, hang, crash, exit, an
  error result, a mid-process `result`, raw lines; the list is in the
  script's header). `FAKE_ENGINE_DEFAULT` scripts prompts with no marker
  (a pick-up, a late Allow); `FAKE_ENGINE_LOG` gets every turn's prompt
  and every bridge answer. Throwaway HOME, the Keychain in memory
  (`keychain::use_memory_for_e2e`), no model, no account, no network.
  Scenarios: a normal turn (the final reply as a bubble, the narration and
  steps in "What it did", usage, the session resumed), approvals (Allow
  runs, Deny doesn't, the step marked declined; Always allow; two agents'
  cards at once), a plan grant (one card, the covered command's "Under your
  OK" line), a login card (the agents' browser first, one card, asked once,
  a decline wakes the agent), a result card and its v2 (Ask for changes),
  tools the app refuses (an unknown agent, a file outside its folders),
  delegation and the hop cap (a ping-pong stops at six), usage-limit
  failover (the quiet "Switched to …" line; after acting, the same
  conversation resumed on the other account; every account out, one line;
  carrying on with Codex after the card), crashes, exits and error results
  (each ends in a line, the partial kept, one pick-up then an error), a
  `bypassPermissions` init stopped, Stop (mid-reply, on a hung engine, with
  a card waiting), interrupt, queueing (batched; never across
  conversations; while a card waits), several conversations (a session
  each, swapped per turn, a crash picked up in its own), a lost transcript
  put back, a `result` with the process left running, a second round after
  a `result`, garbage lines, the approval wait running out, a 2 MB command
  output, deleting an agent mid-turn, routines (one firing, one in steps
  waiting on "OK to go on?", one failing into a retry), Codex `exec` turns,
  and the morning brief composed from all of it. `AGENTS_FAKE_KEEP=1` keeps
  the HOME. A run ends with a summary by engine (claude, codex app-server,
  codex exec, opencode) and the opt-in scenarios it skipped, also appended
  as a Markdown table to `$GITHUB_STEP_SUMMARY` or `$AGENTS_FAKE_SUMMARY`
  when set. Not covered: the user's Chrome, and anything a model decides.
- `scripts/agents-e2e.sh [scenario…]` (opt-in, real turns, on Haiku): `src-tauri/examples/agents_e2e/main.rs` drives the real
  runner, store, bridge and MCP tools through the same Tauri commands the UI
  calls, on `claude --model haiku`, in a throwaway HOME (only the keychain is
  linked, for sign-in). Scenarios: memory across turns, quit mid-turn and
  relaunch (a second process, SIGKILLed), lost session file, a bound project agent
  (runs in the project, leaves a change card), delegation +
  two agents at once + the hop cap, Stop and interrupt, approvals (Allow,
  late Allow after a shortened wait, Always allow), a fake CLI (startup
  error, garbage output, crash, bare error code), damaged store files, 20
  rapid messages, a session's questions (`session-prompt`: Chief → Site
  Builder → a fresh untrusted project; the trust card in both chats, Allowed
  in the Chief's; trust recorded; the edit's permission card; the edit; a
  change card), Stop ending a turn's whole process tree (a background
  child included), quitting mid-turn (the Exit hook, then relaunch), and more
  turns than slots, and the Memory tab (`memory-tab`: an entry added there is
  read by the next turn, the instructions untouched, Remember this
  summarises on Haiku, and approval requests from no live turn are refused
  without a card). `SHIPSTUDIO_AGENTS_APPROVAL_WAIT_SECS` shortens the 240s
  approval wait in debug builds only. `AGENTS_E2E_KEEP=1` keeps the HOME.
- `cargo test --lib agents::tray agents::quick_entry`: the menu model (sections, order, labels, caps, hidden agents), the quit check, both icons decode, shortcut parsing, labels and conflicts.
- `pnpm vitest run src/lib/agentsDesktop.test.ts src/components/QuitConfirmModal.test.tsx`: the quit dialog's wording and defaults, shortcut recording, quick entry's recipient.
- `node scripts/harness-capture.mjs settings-agents` / `agents-new-with-defaults`: Settings → Agents with the defaults for new agents (chosen, a model menu open, the chosen engine signed out, an engine with no models listed), and the New agent dialog opening on them.
- `node scripts/harness-capture.mjs agents-quit` / `agents-quick-entry` / `agents-desktop`: the quit guard, quick entry's composer (`root: 'quick-entry'`), and its settings.
- Codex: `scripts/agents-e2e.sh codex-memory codex-stop codex-delegation
  codex-approvals` runs those scenarios on Codex. With Codex signed in they
  use the account (its `auth.json` copied into a throwaway `CODEX_HOME`);
  otherwise the real `codex` binary talks to a scripted Responses endpoint
  (`scripts/agents-e2e-codex-model.py`, passed in through the debug-only
  `SHIPSTUDIO_AGENTS_CODEX_CONFIG`), which proves resume, streaming drafts
  kept on Stop/interrupt, delegation through the bridge, and the approval
  round-trip (Allow, Deny with a note the model reads, late Allow, Always
  allow) for an escalated command, not a model's judgement.
  `AGENTS_E2E_CODEX=real|scripted|skip` forces one;
  `SHIPSTUDIO_AGENTS_CODEX_EXEC=1` runs them on the `exec` fallback.
- `scripts/agents-e2e.sh behaviour` (opt-in, about $1.50 for three runs):
  `examples/agents_e2e/behaviour.rs` checks behaviour rather than plumbing,
  each scenario in its own HOME, several runs, with pass rates per check:
  the Chief delegates work that belongs to a specialist (named or not) and
  answers trivial questions itself; one brief and no chatter between agents;
  the Chief reports back unprompted; reminders and "in two hours, tell me"
  get a check-in; no promise of a later update without a check-in or an
  answer actually arriving; every message gets a visible reply; a
  correction is fixed without apology; "ask before sending email" holds
  across turns and sending happens on yes; a fresh Chief offers a daily brief
  and sets it up only on yes; a blocked delegate's blocker reaches the user.
  It prints tokens (the CLI's own), cost, time to first word, and where turn
  time goes (`agents::timing`: our prep, CLI start-up, tail after the
  result). `AGENTS_E2E_RUNS`, `AGENTS_E2E_JOBS`, `AGENTS_E2E_ONLY`,
  `AGENTS_E2E_OUT=<file.json>`.
- `node scripts/harness-capture.mjs agents-`: memory (`agents-memory`, `agents-memory-edit`, `agents-remember`), a routine's past runs and a pending retry (`agents-schedule-history`), project binding (`agents-project-*`), Chief audit (`agents-chief-audit`), brief in progress, team, What's in flight (`agents-team-overview`, via ⌘K), @mention menu, approval, secure input (`agents-secret-*`, `agents-secrets-editor`), first run (keep-awake off and on), new
  agent, import, Claude Code missing, the engine picker (`agents-engine-picker`), Codex not signed in (`agents-engine-unavailable`), one engine installed (`agents-engine-one`), a Codex that can't ask (`agents-codex-cant-ask`) and a Codex agent's chat (`agents-codex-chat`).

## Real end-to-end tests

The core jobs, on real `claude --print` turns (Haiku), at the independence
levels people pick: `scripts/agents-e2e.sh core` (all seven, about $0.06 and
under two minutes) or one `core-…` scenario
(`src-tauri/examples/agents_e2e/core_jobs.rs`). Opt-in, never part of the
default run. Like the rest of the suite it runs in a throwaway HOME (app
data, agents, projects root and Claude Code's session files under it; set
`AGENTS_E2E_HOME` to choose where), signs in through the login keychain
(linked, read only, never copied) and is silent: `SHIPSTUDIO_AGENTS_SILENT`
(debug builds only) stops every banner and sound, even for an agent the
Chief makes mid-run.

| Scenario | Checks |
|---|---|
| `core-delegate` | Bold: the Chief creates Filer (on the saved default model), delegates a file write in its home, hears back; no cards anywhere |
| `core-chain` | Bold: `mkdir`, writes, `ls`, a `for` loop and a log in `$TMPDIR` in one Bash call; no card, its "Allowed automatically — Bold" receipt in What it did |
| `core-often` | The same chain at Careful: a card (allowed, so it finishes) |
| `core-push` | Bold: `git push` to a local bare remote raises a card; denied, nothing reaches the remote |
| `core-result` | `share_result` with a file: one v1 result card naming it, no card for the write |
| `core-kill` | The engine SIGKILLed mid-reply: the partial kept as stopped, a plain error line, and the next message answered |
| `core-search` | WebSearch at Bold: no card, a search step and its receipt |

What the first run found and fixed: an agent asked to `git push` a repository
in its home refused outright ("the push card can't be created"), because the
prompt said to push "only with `push`", the tool that serves projects only.
A push outside the projects now goes through git and its card
(`prompts::PROJECTS`). Not covered: Codex, a project-bound agent's push,
and resuming a killed turn (it ends honestly instead).
