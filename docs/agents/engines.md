# Engines: Claude Code, Codex or OpenCode (`agents/engine.rs`, `agents/codex_app.rs`, `agents/codex.rs`, `agents/opencode.rs`)

Each agent has `engine: "claude" | "codex" | "opencode"` (default `claude`), so it can run
on a ChatGPT plan, or on any provider OpenCode is set up with (a model on this
Mac included), with the same chat, tools, memory and Chief around it. The
editor's **Runs on** (`AgentEngine.tsx`) appears only once two engines are
installed; with one there is nothing to choose, and the dialog's foot has a
quiet "Also use Codex" that opens the same set-up terminal as the chat's. An
installed engine that isn't signed in (Codex: `codex login status`; Claude
Code counts once installed) is disabled, with "Codex isn't signed in." and
Sign in. A new agent starts where **Settings → Agents** says new agents start
(see "Defaults for new agents" below), and `agents_create` refuses an engine
that isn't ready, whether it was chosen or defaulted. One line says what protects an agent on that engine
(`engineProtections`), never more than is enforced: for Claude Code, the
app's own tools and the user's own allow rules don't ask; for Codex, apps
connected to Codex itself run outside its limits. When `EngineInfo.asks` is
false (a Codex without a usable app-server), the chat says so above the
composer and the phone's agent sheet says so under "Runs on"
(`engineCantAsk`). A schema check that timed out or didn't start is not
cached, so a slow moment doesn't stick as "can't ask". An
agent on an engine other than Claude Code wears a small badge in the sidebar
and the team view. Model offers
that engine's own list: Claude Code's aliases, Codex's own
`models_cache.json` (`visibility: list`, its order), or OpenCode's
`opencode models` (see "OpenCode"). The Chief can set it on
`create_agent` / `update_agent`; both refuse an engine that isn't ready.
Switching clears the session and the model, leaves a note ("Runs on Codex
from its next message"), and the next turn gets the recent conversation
(`Agent.newEngine` → `with_recap`).

## Defaults for new agents (`agents/defaults.rs`)

Settings → Agents → What agents run on (`AgentDefaultsSettings.tsx`) sets what
a new agent starts on when nobody picked, saved in the app's settings
(`AppState::agent_defaults`: `engine`, `claudeModel`, `codexModel`,
`opencodeModel`):

- **New agents start on** — Claude Code | Codex | OpenCode, only the engines
  `agents::engine` runs. One that isn't installed and signed in is greyed out,
  and `agents_set_defaults` refuses it. Never chosen, the rule decides:
  Claude Code when ready, else the first engine that is
  (`engine::default_for`).
- **Model on Claude Code / Codex / OpenCode** — one row per installed engine:
  "Default" (no `--model`) and only the models that engine itself
  reports or accepts: Claude Code's aliases (said by what they're for, the
  alias beside it), Codex's `models_cache.json`, OpenCode's `opencode
  models`. An engine that lists none
  has no menu, just "Codex hasn't listed its models, so new agents use its
  default."

Nothing is trusted on the way out (`defaults::view_of`, carried in the
overview as `defaults`): a chosen engine that stops being ready (signed out)
stays chosen, but `startsOn` falls back to the rule and the row says
"Codex isn't ready, so new agents start on Claude Code for now"; a saved model
the engine no longer lists is its default.

Who reads it: the New agent dialog opens on `startsOn` and that engine's
model, and switching engine there takes the other engine's default model;
`agents_create` fills in whichever of engine and model wasn't given (an empty
model is a choice, the engine's own); the Chief's `create_agent` (which takes
no model) and the phone's `agents.create` use both. **Existing agents never
change** with it, and an existing agent moved to another engine goes to that
engine's own default, as before. ⌘K "What new agents run on, and their model…" opens
Settings on it. The phone reads it from the overview and sets it with
`agents.setDefaults` (docs/mobile.md, "Settings").

**The boundary.** `engine::Engine` is what an agent is on; `driver::Driver`
is how one turn runs it (`ClaudePrint`, `CodexApp`, `CodexExec`, `OpenCodeAcp`), picked once
per turn. It answers everything engine-specific about starting a turn (the
sign-in check, who names a new session, the command line, whether stdin stays
open, the leftover-process mark, capabilities read before the turn), and the
runner reads each engine's output as the shared `stream::Step`s. A third
engine is an `Engine` variant, a module for its command line and stream, and a
`Driver` variant; the compiler names the rest.

A Codex turn is one `codex app-server` (`agents/codex_app.rs`), spoken to
over JSON-RPC on stdin/stdout:

```
codex app-server
  -c permissions.shipstudio_agent={extends=":workspace",network={enabled=false},
       workspace_roots={<home or project dirs>=true},
       filesystem={<each existing .git / .shipstudio in them>="read"}}
  -c default_permissions="shipstudio_agent"
  -c mcp_servers.app={url=…/mcp/agent,bearer_token_env_var="SHIPSTUDIO_AGENTS_BRIDGE_TOKEN",
       tool_timeout_sec=300,default_tools_approval_mode="approve"}
  -c project_doc_fallback_filenames=["CLAUDE.md"]
  -c mcp_servers.<granted app | browser | user_chrome>={url=…,bearer_token_env_var=…,
       tool_timeout_sec=300,default_tools_approval_mode="approve"}
→ initialize, initialized
→ thread/start {cwd, approvalPolicy:"on-request", approvalsReviewer:"user",
                model, developerInstructions}
               (or thread/resume {threadId, …}, thread/fork {threadId, lastTurnId, …})
← result.approvalsReviewer "user", approvalPolicy "on-request", or the turn stops
→ turn/start {threadId, input:[prompt], approvalPolicy, approvalsReviewer:"user"}
```

The permissions profile (Codex 0.166+, read off `codex --version`) is what
keeps `.git` and `.shipstudio` read-only: Codex accepts a glob only to deny
*reading*, so the folders are listed by path (`reach::protected_paths`: the
roots, the projects in them and copies under `.worktrees/<project>/`, three
levels deep, at most 400). A root, a project or a folder git works in also
lists the ones it doesn't have yet, so a turn can't create a `.shipstudio`
(or `.git`) there either, as Claude Code's pattern rules already ensure
(checked on 0.166: a "read" entry for a missing `.shipstudio` refuses its
`mkdir`; without one it is created). Verified on 0.166 with `codex sandbox -P`: a nested
project's `.git` and `.shipstudio` refuse a write while the project stays
writable, and `thread/start` answers with the profile active. Re-checked on
0.166: a `"<root>/**/.git"="read"` entry is refused ("filesystem glob path …
only supports `deny` access"), and `deny` would stop git reading its own
store, so there is no pattern to fall back on. The list is fixed when the
turn's process starts, so a `.git` created during a turn (`git init`, `git
clone`), one deeper than three levels, or past the cap isn't protected until
the next turn scans again (the first two) or at all (the cap).
A thread names no `sandbox` of its own then, since it would replace the
profile. An older Codex keeps the legacy
`sandbox_workspace_write.writable_roots` + `network_access=false` (and the
thread's `sandbox:"workspace-write"`), which only protects each root's own
top-level `.git`.

Its messages map onto the same `stream::Step`s as Claude Code's stream-json,
and only those in our own thread (a sub-agent's run in threads of their own
and stay internal): the thread id → session; `item/started agentMessage` +
`item/agentMessage/delta` → a draft, and `item/completed agentMessage` → the
reply in its place; other items as they start → the activity line (labelled
as the matching Claude Code tool); `thread/tokenUsage/updated` (`last`,
summed over the turn) → usage (tokens only: a plan reports no price;
duration timed here); `turn/completed` → done, or the error when `failed`;
`error` with `willRetry` → "Reconnecting to Codex". Done closes stdin, and
the app-server exits.

**Approvals.** Sandboxed commands run without asking, like Claude Code's
`acceptEdits` edits. Anything that needs more reaches us as a request and
becomes the same card a Claude Code call gets, through `mcp::decide`
(one-time grant from a late Allow → "Always allow" rule → card):

| Codex asks | Card as | Allow / deny |
|---|---|---|
| `item/commandExecution/requestApproval` (the model asked to escalate) | `Bash {command}` (shell wrapper peeled), Codex's reason under it | `accept` / `decline` |
| `item/fileChange/requestApproval` | `Edit {file_path}` (paths from the item) | `accept` / `decline` |
| `mcpServer/elicitation/request` with `_meta.codex_approval_kind = "mcp_tool_call"` (a write tool on the user's own MCP servers) | `mcp__<server>__<tool> {tool_params}` | `accept` / `decline` |
| `item/permissions/requestApproval` | "Allow more access" (network, paths) | the requested profile for the turn / none |

**The shell wrapper, peeled exactly** (`codex::unwrap_shell`). Codex shows a
command as `/bin/zsh -lc <script>` with the script as one quoted word:
`'…'` when it holds no single quote, and `"…"` (with `\"`, `\\`, `` \` `` and
`\$` escaped, or quoted runs side by side) when it does. Only the first form
used to be peeled, so any script with a single quote in it (a quoted
address, a `--jq '…'` filter) reached the rules still wrapped in double
quotes, as one word nothing could read, and asked. Observed on the owner's
Mac, 17 and 18 Dec 2026: every command card from his Codex agents in those
two days was this (a public `curl` GET, an OpenStreetMap query, four `gh
api` reads); replayed with the wrapper peeled, none asks. The double-quoted
form is undone only when it is exactly one quoted word; a bare `$` or
backtick inside it (which the outer shell would fill in), a `\'` outside
quotes, or anything after the word leaves it as written, which asks.
Only a shell's `-c` is peeled (`sh`, `bash`, `zsh`, `dash`, `ksh`, by
name): `/usr/bin/git -c user.name=x push --force` is git with a setting, and
was once read as the script `user.name=x push --force`, which nothing takes
for a push.

A decline carries no message, so what the agent is told ("the user said no,
and told you: …", or "hasn't answered yet") goes as `turn/steer` just before
it: queued on the open turn, the model reads it with the declined call's
result (sent after, it can miss the turn). Questions (`requestUserInput`)
and other elicitations are declined with a steer to ask in the chat;
requests we don't handle get a JSON-RPC error rather than hanging.

No network is set on the command line and again on the thread, so a
`network_access = true` in the user's own `~/.codex/config.toml` can't widen
it (checked on 0.166: `codex sandbox` with `network_access=true` reaches the
internet and with `false` doesn't; `thread/start` echoes `networkAccess:
false` even when the command line said `true`).

**Stop and ⌘Enter** send `turn/interrupt` and wait up to 3s for the turn to
end (`interrupted`) before the process tree is stopped. Codex sends no
completed message for a reply cut off, so the draft is kept as stopped,
exactly as for Claude Code.

**Fallback.** `codex_app::available` asks the installed Codex for its own
protocol schema (`app-server generate-json-schema`, ~0.1s, once per binary
until it changes; a check that timed out, didn't start or was killed is asked
again next time) and needs every method above. Without them a turn is
`codex exec [resume <thread id>] --json --skip-git-repo-check` with the same
`-c` overrides plus `sandbox_mode="workspace-write"`, `approval_policy="never"`
and `developer_instructions`: replies arrive whole, nothing can ask (exec
forces approvals to "never"), and the prompt says so instead
(`prompts::for_codex_exec`). Debug builds force it with
`SHIPSTUDIO_AGENTS_CODEX_EXEC=1`.

Capabilities come from what we serve it, its built-ins, `codex mcp list
--json` and the servers the turn is given on its command line (its granted
apps and the browsers, which Claude Code's `init` lists itself), read before
each turn (Codex announces no tools). Failures read as
"Codex is out of usage until 7:18 PM." (from its "try again
at 7:18 PM", this Mac's time) and "Codex is signed out." (checked before the
turn, which otherwise spends 20s retrying a 401), with "Sign in to Codex"
running `codex login`. A vanished thread (`thread/resume` → "no rollout
found") is replaced once, like a lost Claude session.

What still differs from a Claude Code agent, verified on Codex 0.166:

- **What asks.** Claude Code asks for every command not allowed; Codex runs
  commands inside its sandbox (the agent's home and the user's projects, no
  network) without asking, and only going past it asks.
- **Memory.** `developer_instructions` is set when a thread starts; Codex
  re-reads the project doc every turn and hands over a changed one, so an
  unbound agent's CLAUDE.md is its project doc and memory edits reach the
  next turn. A bound Codex agent runs in its project, whose own AGENTS.md
  (or CLAUDE.md) loads; its identity rides in the developer instructions.
- No Claude in Chrome; "Apps" are the MCP servers set up in Codex.

Not verified against a signed-in ChatGPT account (none on the build machine):
real model behaviour on these prompts, the real usage-limit response (its
wording was produced by Codex itself from a scripted 429), and a real reset
time. The e2e Codex scenarios run on the account when one is signed in.

## OpenCode (`agents/opencode.rs`)

An agent can run on **OpenCode** (`engine: "opencode"`), on whichever
providers the user set up in OpenCode itself: an API key, a subscription it
supports, OpenCode's own free models, or a model served on this Mac (Ollama,
LM Studio, llama.cpp). It is "ready" once `opencode models` lists a model it
can run; there is no one sign-in to check, and "Sign in" opens `opencode auth
login` to add a provider. The model picker lists `opencode models --verbose`
(a minute's cache), each by its own name and provider; a model whose address
(its catalogue `api.url`, or its provider's `baseURL` in `opencode debug
config`) is a loopback one says "· on this Mac". Nothing else is called local.

A turn is one `opencode acp` (the Agent Client Protocol: JSON-RPC on
stdin/stdout), like Codex's app-server:

```
OPENCODE_CONFIG_CONTENT={model, instructions:[<0600 prompt file>, <cwd>/AGENTS.md|CLAUDE.md],
                         permission:{…}, agent:{build:{permission:{…}}}, default_agent:"build",
                         share:"disabled", autoupdate:false, experimental:{mcp_timeout}}
OPENCODE_DISABLE_PROJECT_CONFIG=1  OPENCODE_DISABLE_AUTOUPDATE=1  OPENCODE_DISABLE_SHARE=1
opencode acp
→ initialize
→ session/new {cwd, mcpServers:[{type:"http", name:"app", url:…/mcp/agent,
                                  headers:[{Authorization: Bearer <turn secret>}]}, <its apps>]}
  (or session/load {sessionId, …}, which replays the conversation first)
→ session/prompt {sessionId, prompt:[text]}
← session/update … ; session/request_permission … ; the prompt's answer {stopReason, usage}
```

- **No secret on argv or in a file.** The bridge secret is only in the
  `session/new` headers, over stdin. The inline config carries no secret.
- **Project config is off.** Checked on 1.18.29: a project's
  `.opencode/agent/build.md` saying `bash: allow` let commands run without
  asking. With `OPENCODE_DISABLE_PROJECT_CONFIG` a project can't loosen
  anything; since that also stops OpenCode reading the folder's `AGENTS.md`,
  the turn hands it over itself (then `CLAUDE.md`: an unbound agent's home,
  its instructions and memory). The system prompt goes in a 0600 file of the
  turn's, as an instruction file, removed when the turn ends.
- **Permissions** (`opencode::permissions`): `"*": "ask"`; reading,
  searching, LSP, todos and skills `allow`; `edit`, `bash`, `webfetch`,
  `websearch`, `codesearch`, `external_directory` `ask`; `**/.git`,
  `**/.git/**`, `**/.shipstudio`, `**/.shipstudio/**` edits `deny` (checked:
  refused without an ask); `task` (a sub-agent, whose asks would run in a
  session of its own), `question` and `doom_loop` `deny`. The app's own
  server and the turn's given servers (its granted apps through the relay,
  the browsers) are `<name>_*: allow`, as for the other engines, since each
  decides its own calls. The same rules go on the `build` agent and on
  `mode.build` (OpenCode folds a user's `mode.build` into the agent after
  every config file, the inline one included: checked, it turned `bash:
  ask` into `allow`), and `build` is made the default, so the user's own
  agent files can't loosen them either. The inline config outranks the
  user's global `opencode.json`; `OPENCODE_PERMISSION`, which OpenCode
  merges over everything, is taken out of the turn's environment.
- **No language servers or formatters** (`lsp: false`, `formatter:
  false`), whatever the user's config turns on: both run the project's own
  code (an ESLint config, a Prettier plugin) on a read or an approved edit,
  with no card for running it. Claude Code and Codex run neither.
- **Edits are judged by where they land.** An edit's path is checked as
  written and with every symlink followed; both must be in the turn's
  folders to go through without a card, so a repo's `notes.md -> ~/.zshrc`
  or `hooks -> .git/hooks` asks (or is refused), and a dangling link, which a
  write would create at its target, always asks.
- **Every ask is ours.** `session/request_permission` is answered `once` or
  `reject`, never `always`. Classified from what it carries
  (`Conversation::classify`): a command → `Bash {command}`; an edit inside
  the turn's folders → through, as `acceptEdits` (inside `.git` /
  `.shipstudio` or a folder its settings keep read-only → refused); an edit
  elsewhere → `Edit`/`Write {file_path}`; a folder outside its own → `Read
  {file_path}` (its own folders pass); a URL → `WebFetch`; a query →
  `WebSearch`; a tool of a user's own MCP server → `mcp__<server>__<tool>`;
  anything it can't name → refused. Each goes through `mcp::decide`, so the
  levels, "Always allow", plans, grants, outside-text caps and the broker's
  live-turn check are exactly Claude Code's and Codex's.
- **A no.** ACP's answer has no room for a message, and a reject ends
  OpenCode's loop with nothing said, so what the agent is told ("the user
  said no, and told you: …", "hasn't answered yet") goes as the next
  `session/prompt` once the round ends, and its answer is the reply (at most
  four follow-ups a turn). A reject also makes OpenCode refuse every other
  ask still open in the session: asks are answered one at a time, and those
  are answered without a card (`opencode::Gate`).
- **Stream.** `agent_message_chunk` → a draft, the reply when the next tool
  call or the round's end comes; `tool_call` names the tool,
  `tool_call_update` with input → a "What it did" step (named as the matching
  Claude Code tool: `bash` → Bash, `write` → Write, `webfetch` → WebFetch…),
  its growing output → "Show output", `completed` / `failed` (a rejected one
  → declined, a non-zero exit → failed) → its result. `usage_update`
  `used`/`size` → the context meter. The prompt's `usage` → tokens (input,
  output plus thinking, cache read/write), summed over follow-ups; OpenCode's
  `cost` is its own estimate from list prices and is not kept.
- **Sessions.** The session id is parked per conversation like any engine's;
  `session/load` replays the history as updates before it answers, and none
  of that is read as this turn's. A session it can't load ("Internal error:
  OpenCode service failure") is said as "Session not found", so the runner
  replaces it once with the recap, as for a lost Claude session.
- **Stop** sends `session/cancel`; the round ends `cancelled`.
- **Requests it makes of a client** (`fs/write_text_file`, which 1.18.29
  sends after an edit is allowed even to a client that said it can't,
  terminals) are refused: its own tools do the work.
- **No plan, no crossover.** OpenCode reports no plan limits, so no usage
  readings are ever shown for it, the wallet has only this Mac's OpenCode,
  and carrying on with the other engine is only between Claude Code and
  Codex. A model on this Mac has no limit of ours; nothing else is called
  unlimited.
- **Compaction.** ACP has no compact request: OpenCode's own automatic
  compaction runs by its settings, and the app's tidy starts fresh (with
  memory) instead, as for `codex exec`.

What still differs, verified against OpenCode 1.18.29 with its free Zen
models (the real output is `testdata/opencode-acp.jsonl`):

- **What runs unasked.** Reading and searching files anywhere in its folders,
  and the user's own OpenCode **plugins** (code in their global config,
  which could answer an ask itself, as Claude Code hooks could). Project
  plugins are off with project config.
- **Effort** isn't passed (ACP has no field for it).
- **Capabilities** list our tools, the given servers and OpenCode's shell,
  edits, fetch and search; the user's own OpenCode MCP servers aren't listed
  (their tools still ask, as `mcp__<server>__<tool>`).
- Not verified with a paid provider, a local model server, or a real
  provider error or rate limit (its wording reaches the chat as OpenCode says
  it).

**What may be said about it** (for the site and README): agents can run on
OpenCode with any provider it supports, including models on your own Mac;
every command, web fetch and edit outside its folders asks through the same
approvals; usage shows tokens only. Not: that OpenCode is sandboxed (it
isn't; the approvals are the wall), that local models are free or unlimited
unless they really are served from this Mac, or any usage limits for it.
