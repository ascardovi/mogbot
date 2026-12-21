# Agents that work in a project (`src-tauri/src/agents/project.rs`)

An agent can be bound to one project (`Agent.project`, a path from
`list_projects`), from the editor's **Works in** or by the Chief
(`create_agent` / `update_agent` take `project`, a name or path; `"none"`
unbinds). Unbound agents run exactly as before; nothing is migrated.

- **The turn runs in the project** (cwd), so its CLAUDE.md, `.claude/` settings
  and `.mcp.json` load. `--add-dir` gets the agent's home first, then the usual
  folders.
- **The identity comes in the appended system prompt**, with the home's path
  so the agent can keep editing its memory. Verified on Claude Code 2.1.318: a
  CLAUDE.md in an `--add-dir` folder is not loaded; with
  `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` it is, but so is every other
  added folder's (every external project's rules would leak in). `--resume`
  works across a cwd change, so binding keeps the conversation.
- A bound folder that's gone fails the turn with an error naming it.
- The header shows a quiet folder chip that opens the project.

**Change cards.** Before a bound agent's turn the runner snapshots the
project's working tree as a git tree object (through a throwaway copy of the
index, so the user's staging is never touched); after the turn, however it
ended, it snapshots again and diffs the two (`--numstat`, `--name-status`). If
anything changed, a `changes` message records the files with +/- counts, the
branch and both snapshot ids. Edits already present before the turn don't
count; a commit mid-turn doesn't hide work. The card leads with **Open
preview** (opens the project) and **See changes**; the receipt — branch,
line counts, the file list — is one click down. A file opens the app's own
diff modal on this turn's change only (`agents_change_diff`, which reads the
project and snapshots from the stored card). No deploy status: nothing here knows whether that commit deployed.
Limits: another agent or the user editing the same project during the turn is
counted too; the snapshots are unreferenced git objects, so after `git gc`
prunes them the diff says it can't be shown.

## A copy of the project per task (`src-tauri/src/agents/task.rs`)

A bound agent works in its own copy of the project (a git worktree on its own
branch), never in the user's folder, so two agents, or an agent and the user,
can't trample each other. The UI says "a copy of acme-site", "Keep changes",
"Discard"; git stays underneath.

- **When**: a turn of a bound agent with no open copy makes one before it
  starts (the working directory is fixed at spawn, so it can't wait for the
  first edit). The copy (`Agent.copy`) stays open across turns until the user
  keeps or discards it, so follow-ups land in it. A turn that made a copy and
  left it exactly as it started removes it again: questions cost nothing.
  The timeline gets a "Started a copy of acme-site" step.
- **Where**: `<projects root>/.worktrees/<project>/<agent>-<task>-<id>`, the
  folder Ship Studio's own worktrees use (openable by the workspace, listed by
  no dashboard, never inside the project). Branch `<agent>/<task>-<id>` from
  the agent's name and the request's first words. Locked with reason
  `agent-copy:<agent id>`, so `git worktree prune` and a plain remove leave it.
  Ship Studio sees it as an ordinary locked worktree.
- **What comes along**: `.shipstudio/project.json` seeded on its own dev port
  (the seeding `add_worktree` uses), and git-ignored root `.env*`,
  `.claude/settings.local.json` and `node_modules` (up to 3 levels deep).
  Only ignored files are brought in, so none becomes a change Keep would
  commit. `node_modules` is cloned copy-on-write (`cp -c`): measured on a
  317 MB / 31k-entry pnpm tree, 4.7s and no measurable change in free space.
  Where cloning fails nothing is copied and the prompt says dependencies
  aren't installed.
- **Limits**: no cap on open copies per project (it was 4, which stopped a team of six on one app); none is made with under 2 GB free.
  Both fail the turn with a sentence saying what to do; nothing falls back to
  the user's folder.
- **Its own branch, always**: committing, Keep and cleanup first check the
  copy's HEAD is still `refs/heads/<its branch>`. If the agent switched branch
  or detached, they refuse and touch nothing ("The copy isn't on its own branch
  any more — open it to check"); the card shows that line. Even Discard keeps a
  detached copy whose commits no branch holds.
- **Commits**: what a turn leaves uncommitted is committed on the copy's
  branch at the end of the turn (`--no-verify`; bookkeeping, not the user's
  commits), with the `Made-With: <engine>` trailer when attribution is on.
  Never staged: `.shipstudio/` (excluded, and a tracked `project.json` is
  skip-worktree in the copy), `node_modules`, `.env*` (not `.env.example`),
  files over 5 MB, and files whose *added* lines look like a credential (a
  Keychain value, a known token prefix, a private key, `SECRET_NAME=literal`).
  They stay in the copy and the card lists them ("Not included: .env.local
  (looks like secrets)"); a root `.env` the agent edited that git ignores is
  "changed .env — not included". Nothing is committed while conflicts are
  unresolved or a file has added `<<<<<<<` / `>>>>>>>` lines (a bare `=======`
  isn't counted: Markdown underlines).
- **The card**: a turn that changed the copy leaves a `changes` card listing
  everything on the copy's branch (from the base commit's tree: what Keep
  brings), plus `leftOut` and `warning`. Only the newest card of the open copy
  is live: "Changes are ready" (or "Changes so far" while the agent works),
  Keep changes · Review · Preview · Discard, and ⋯ → Open a pull request.
  Keep's tooltip says it adds the agent's commits to `<branch>`.
- **Keep** (`agents_copy_keep`): only into the branch the copy was made from.
  If the project is on another branch now, it answers `otherBranch` and keeps
  nothing; "Keep into <current>" (the note names both branches) sends `into`,
  and only an `into` equal to the current branch keeps there. The project's
  branch is then merged into the copy, so an overlap stops *in the copy*
  (`conflict`); conflict markers stop it too (`markers`), checked before
  committing and again on what the fast-forward would bring. Then the project
  fast-forwards. A project mid-merge / cherry-pick / revert / rebase, unsaved
  edits to the same files, and untracked files in the way each refuse in a
  sentence. `conflict` / `markers` / `otherBranch` are kept on the copy
  (`copy.stuck`) until the next turn or Keep, so the Mac's and the phone's
  cards show them however often they re-render.
- **Discard** (`agents_copy_discard`): asks first; the copy and its branch go.
  Both re-check "is it working?" under the repository lock: a turn claims the
  agent before it prepares its copy, so a Keep can't remove the folder a turn
  is about to start in. Both name the copy, so a stale card can't act on a
  newer one.
- **Preview** opens the copy in the pane beside the chat (Open in workspace
  from there opens it as a workspace project); **Open a pull request**
  opens it and queues the workspace's own Submit for review modal
  (`lib/reviewHandoff.ts`), which only creates the PR when the user submits.
- **Cleanup** (agent deleted, launch sweep): what's pending is committed to the
  copy's branch first; a copy holding anything that can't be committed (a
  secret, an unresolved merge, another branch) is kept. The branch goes only
  when merged. Changing an agent's project while a copy is open is refused
  (`agents_update`, `update_agent`); the editor asks Keep / Discard / Cancel
  first. The workspace's Force Remove of an agent's copy needs a confirmation
  naming the agent (`remove_worktree`'s `confirmAgent`).
- **Lock**: one per repository (its common git dir), so agents bound to a
  repo's main checkout and to one of its worktrees serialise. `git worktree
  add` gets 300s.
- **Opt out**: "Work directly in the project" in the editor (`workDirectly`).
  Unbound agents, non-git folders and repos without a commit run as before.
- **Phone**: `agents.keepCopy` (with `into`) / `agents.discardCopy` (gated by
  `welcome.methods`), as a card under the newest copy card: Discard outlined,
  Keep the neutral answer colour (as Allow), never the agent's. What stopped
  a Keep comes from `copy.stuck`. Preview and pull requests stay on the Mac.
- **Codex**: its sandbox keeps every `.git` read-only, writable roots or not
  (checked with `codex sandbox -P :workspace` on 0.166; adding the project's
  `.git` to `writable_roots` didn't help), so a Codex agent can't commit in its
  copy. It doesn't need to: the turn's end commits, and the prompt says so.
- Not built: a `start_task` tool to begin a fresh copy mid-conversation; the
  sidebar and dashboard still count agent copies as ordinary worktrees; the
  agent's project `session_*` tools still drive the user's own folder.
