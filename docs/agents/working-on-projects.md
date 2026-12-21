# Working on projects (`src-tauri/src/agents/sessions.rs`)

*Since 16 Dec 2026 agents keep only `project_list` and `project_create` from
this set; `project_open` and the `session_*` tools are retired (an agent works
in the project's folder itself, with its engine's own sub-agents). The rest
of this section is how they worked.*

Agents work on projects the way Remote Access does: in the
project's real agent tabs (backend PTY sessions), so the user can open the
project and carry on the same conversation. It is Remote Access's toolset,
run by the same handlers in `remote_access/tools.rs`, under names that can't
be confused with agent-to-agent `message_agent`:

| Agents | Remote handler |
| --- | --- |
| `project_list` / `project_create` / `project_open` | `list_projects` / `create_project` / `open_project` |
| `session_message` (the default) / `session_start` | `message_agent` / `start_agent` |
| `session_wait` / `session_read` / `session_key` / `session_close` / `session_progress` | `wait_for_agent` / `read_agent` / `press_key` / `close_agent` / `show_progress` |
| `preview_screenshot`, `git_status`, `deploy_status` | same |
| `push` | own: a card instead of the PIN |

- **Scope:** every project in the app (agents already run as the user with
  every project as an `--add-dir`), not the remote's opt-in list.
  `project_create` doesn't share the project for remote access and doesn't
  switch the window.
- **Answers:** the shared STATUS / reply / NEXT shape, with remote tool names
  rewritten to the agent's (`sessions::rename`, whole identifiers only).
- **Chat:** each call runs inside `AGENTS_CALL` (a task-local in
  `tools.rs`), which collects what it started, the replies it saw and its
  screenshots. They become `session` lines: "Started a session in
  acme-marketing", "Sent to acme-marketing · Claude Code 1", the reply (once
  per distinct reply), and screenshots inline. "Open session" opens the
  project with that tab selected (`openAgentSession` →
  `useRemoteAgentControl`). Screenshots are written to the agent's
  attachments and never stored behind the remote's public image links.
- **Window: it never moves because of an agent.**
  - *Sessions* start in the background. `start_agent` emits
    `remote-start-agent`; `lib/backgroundSessions.ts` spawns the PTY with the
    same builder a mounted tab uses (`lib/agentSpawn.ts`: PATH, `--session-id`,
    auto-accept, `--add-dir` libraries, the prompt as argv), then the
    project's tabs adopt it: its in-memory list if this window has opened the
    project (the active tab is left alone), otherwise its saved list in
    `.shipstudio/project.json`, which opening the project restores from. The
    Terminal that mounts then finds the PTY alive (open is idempotent) and
    replays its scrollback, so the conversation is all there. Messages,
    reads, waits and key presses were always backend-only (`pty_session`).
  - *Screenshots* are taken off-screen: headless Chromium (the preview's own
    Playwright capture) against the project's running dev server, found
    through its preview proxy (`proxy::dev_server_port_for`) — so not even
    the page or width of a preview the user is looking at changes. With no
    dev server running, the answer sends the agent to `preview_start`, which
    starts one in the background (see "Running a project from chat").
  - *Closing* a session is the tab's × done in the background, the same way.
  - `project_open` is the one tool that switches the window, because the user
    asked to see the project. "Open session" on a session line does too: the
    user clicked it.
- **Safety:** unchanged shared rules. Text only to agent tabs, never shells;
  a leading `!`, a `/` command outside the allowlist and control characters
  are refused; an opening prompt can't start with `-`.
- **Push:** no PIN. `push` puts a card in the agent's chat ("Push
  acme-marketing") with the branch, origin (credentials stripped), the
  commits and what gets committed first. It has no tool call behind it, so
  no "Always allow" is offered and no rule can skip it. Allow pushes exactly
  the tree the card described (`frozen_tree` / `push_frozen`); a change in
  between pushes nothing. An unanswered card stays up; a late Allow wakes the
  agent to push exactly that (see "Allow / Deny cards wait for the user").
- **Questions a session asks** (`agents/decisions.rs`): when a session stops
  on something it can't answer itself (Claude Code's folder-trust dialog, a
  permission prompt in the tab, any menu or y/n `agent_state.rs` recognises),
  the app raises a card with the prompt's own text and options, and the
  agent's tool call waits on it like `approve` (240s; then the card stays live
  and an answer wakes the agent with "call session_wait"). The card goes in
  the owner's chat **and** where the work came from: up the delegation chain
  (`runner::turn_origin`) to the agent the user asked, plus the chat a window
  is showing. One request id in every chat; answering in any resolves all
  (`decisions::resolve_all`), the others turning into the quiet "Allowed ·
  Yes, I trust this folder" line. It is announced once (`record_quietly` for
  the copies) and counts as "Needs your OK" in each row, ⌘J and the badge.
  Allow / Deny (or the session's other options) send that option's keys
  (its number; for the trust dialog's unnumbered menu, arrows then Enter),
  after checking the session is still asking the same thing. Agents can't
  answer: `session_key` refuses while a question is up, and the prompts tell
  them to say "Allow it on the card above". A message refused because the
  session was asking is sent once the card is answered.
- **Folder trust:** one card per project ("Let Claude Code work in
  demo-site?"). Allow writes `projects["<real path>"].hasTrustDialogAccepted
  = true` into `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`), keeping
  everything else, then answers the dialog in every session of that project
  showing it. Observed with Claude Code 2.1.318 in a throwaway HOME: that is
  exactly what accepting the dialog writes, keyed by the canonical path, and
  an entry with only that key (on the folder or a parent) skips the dialog.
  Nothing is trusted without the card.
- **Change cards:** a message that changed the project leaves a `changes`
  card ("Changed 1 file in demo-site", View diff), once per message.
- **Audit:** the remote's `remote_audit.jsonl`, same rules (reads skipped,
  previews only), with `actor` set to the agent's name. The Remote access
  modal's activity list leaves those out.
- **Bound agents** are still an option; sessions are the default.

## Running a project from chat (`src-tauri/src/agents/project_tools.rs`)

The user never has to open Projects: what the workspace's buttons do, an
agent does from chat, through the same Rust commands and the window's own
dev-server owner.

- `preview_start`: consent card if needed → install if `node_modules` is
  missing → start in the background → wait until it answers → screenshot
  (kept in the chat and the agent's folder, so the phone sees it) → NEXT:
  `share_result` naming the project, whose card has Preview on the Mac and
  Watch live on the phone.
- **Consent** is the dev-server consent (`dev_consent.rs`): a card in the
  agent's chat ("Run bakery's own commands?") listing the scripts and files,
  as the Preview's prompt does. Allow approves exactly the fingerprint shown
  (`approve_dev_server`); nothing installs or starts on Deny or no answer.
  The card has no tool call behind it, so it can't be always-allowed, and no
  independence level answers it.
- **Installs** (`project_install`, or inside `preview_start`) run
  `plan_package_install`'s command (scripts only once approved) on this Mac,
  then `mark_install_scripts_ran`. The output's tail goes back to the agent
  on failure; the prompt makes fixing a missing package the agent's job.
- **The dev server is the window's**: `agents://dev-server` → 
  `useAgentDevServerControl` → `lib/agentDevServer.ts`, which calls
  `startServerForProject` / `stopServer` (the Agents pane's path), then
  `start_preview_proxy` as the workspace preview would. That proxy is what
  `proxy::dev_server_port_for` finds, so screenshots, the pane and Watch live
  all see the server. The window answers on `agents_dev_server_done`
  (status, port, type, the output's tail). The window never moves.
- `preview_stop` (stop, or `restart`), `preview_logs` (status and the last
  40 lines it printed), `git_commit` (`commit_changes`), `git_branch` (list,
  switch with auto-stash, create), `pull_request` (a card saying it pushes and
  who sees it, then `create_pull_request`; refused with uncommitted changes).
- **Budget**: a call answers within 250 s (the engines cap a tool call at
  300 s). An install or cold start still going says `STATUS: installing` /
  `starting`; the install keeps running and the next call waits on it.
- **Who**: a bound agent with a live copy of the project works on the copy
  (its server, its packages) and is refused commit, branch and pull request
  there. Settings (`policy::session_refusal`) treat install, commit, branch
  and pull request as changes. A turn answering outside text can't use the
  changing ones.
- Not added: importing from GitHub, env vars, assets, snapshots/rewind,
  the iOS simulator; agents reach most of those with their own
  file and git tools.
- Not verified: a real `preview_start` in the running app (window round trip,
  install, proxy, screenshot); the parts are unit-tested.

## Where it's working (`src-tauri/src/agents/workplace.rs`)

An agent working in a codebase shows on the Projects side, whichever way it
got there: its own commands (`cd ~/Desktop/Projects/site && npm run build`,
`git -C …`, `--prefix`/`--cwd`/`--dir`), reading or editing files there, a
project tool (`project`), or its binding. Each tool call's paths are walked up
to the nearest folder with a `.git` **directory** (a `.git` file stops the
walk); the home folder and above, a projects root, the app's own data, task
copies (`.worktrees/`) and temporary folders never count. The folder rides on the live status as
`TurnWork.project`, while the turn runs only.

- **Registered, never pinned.** A repository the app doesn't list yet is
  registered through `ensure_external_project_registered` (its "looks like a
  project" check included). Agents never pin it: the Pinned group holds only
  what the user pinned (the owner, 13 Dec 2026; the old `found-projects.json`
  beside the agents is no longer read). `agents://project-found` re-reads pins
  and the list.
- **Temporary folders never count.** An agent's scratchpad under `/tmp`,
  `/private/tmp`, `/var/tmp` or the system temp folder (`$TMPDIR`, as written
  and resolved) is not a project even with a `.git` in it: it is neither shown
  nor registered (`Exclusions::temp`).
- **Desk:** under the project's sidebar row, "Acme Site · Running the build"
  (the working line's words, `atWorkText`); the row shows as working; an
  unpinned project with an agent in it appears under Active. In the open
  project, its Agents section lists agents at work there first. A line opens
  the agent's chat.
- **Phone:** the Projects tab lists the agent on that project's card with the
  same words; those projects sort first after any waiting on a decision.
- Agents' behaviour is unchanged: nothing here routes their work.
