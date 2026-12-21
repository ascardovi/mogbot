# Common Patterns

## Publishing Flow
1. User clicks Push in `PublishBranchDropdown`
2. `publish_branch` commits any pending changes and pushes the **current** branch to origin
3. Whatever the project's host does next is the host's business — we push, we don't deploy

That last point is the change: publishing used to push `HEAD:staging` or `HEAD:main` and then
record `{ url, state, publishedAt }` into `.shipstudio/project.json`. The state was assumed rather
than observed (a literal `"QUEUED"`), the URL was empty or assembled from the project name, and
nothing invalidated it. Deployment truth is now *asked for*, per commit, by the Hosting Flow below.

## Hosting Flow

Answers one question: **did the commit I just pushed actually deploy?**

1. `get_hosting_status` resolves the pushed commit (`origin/<branch>`), reads the project's link
   (`.vercel/project.json`, `.netlify/state.json`, or one the user picked), and asks that provider
   for a deployment **matching that SHA** — never "the most recent deployment", which answers a
   different question and is what the old plugin did
2. Credentials come from the keychain first, then the provider CLI's own login file. A rejected
   token (401 **or** 403) is `Auth::Rejected` and renders as a broken connection — never as healthy,
   and never as data
3. `deriveSectionState` (`src/lib/hosting.ts`) folds auth, link, transport and timing into exactly
   one state. Order encodes the honesty rules: nothing pushed beats everything; auth problems beat
   data; a missing deployment is only ever "not found", never "failed"
4. The row prints the provider's own status word (`status_label`) verbatim — "Ready", "Uploading",
   "Pending review" — so this and the provider's dashboard never disagree. We own the sentence
   around those words, not the words
5. Copy is written to fit: the row's two upper lines get a 184px ellipsised column with no tooltip,
   so anything longer than ~32 characters belongs on the third line, which wraps. A unit test holds
   every string to that budget and the UI harness reports anything that still overflows
6. A failure fetches its own build log and shows the error line, which is the thing people open the
   dashboard for

Verified against live accounts for all three providers, with what is observed versus assumed
recorded in [docs/design/hosting-provider-matrix.md](../../docs/design/hosting-provider-matrix.md).

## Pull Request Flow
1. User clicks "Submit for Review" on a branch
2. SubmitReviewModal opens; the merge target defaults to the project's configured default base branch (falling back to main/master)
3. On submit the modal runs the whole flow itself: commits pending changes (a failed commit aborts with a humanized error — never a PR that silently lacks the user's latest work), generates the title/description via the agent CLI when available (branch-name title as fallback), then creates the PR
4. Backend gathers git context (diff, commits, branch name) and calls Claude CLI for the summary
5. PR is created via `gh pr create`; git/GitHub failures surface through `humanizeGitError` (src/lib/errors.ts) with the branch names filled in

## Workflows and the Inbox (removed)

Ship Studio's Workflows (scheduled read-only agent runs from `.shipstudio/workflows/*.md`) and
the Inbox they filed findings to are gone from this app: agents' routines and "When…" routines
do that job, and their results arrive as chat lines and result cards. What stays on disk is
never touched: the projects' workflow files and Ship Studio's `workflows-state.json` are Ship
Studio's, which keeps running them. This app's own `<slug>-workflows` skill is removed on launch
when it carries this app's version stamp (`RETIRED_SKILLS` in `commands/skills/bundled.rs`);
Ship Studio's `shipstudio-workflows` is never touched.

## Site Migration Flow

Answers one question the old `webflow-to-code` plugin never asked: **does the
rebuild still look like the site?**

1. New Project → **From a URL**. One input, whatever the site was built with.
   `init_migration` scaffolds `.shipstudio/`: the opening status, and the two
   measuring tools embedded with `include_str!` and written into the project,
   because the agent works there and cannot reach this repo
2. The agent is handed a brief (`buildMigrationPrompt`) naming the site, the
   tools, the dev server URL this project actually serves on, and the exact
   shape of `migration.json` — a real run invented three shapes when the schema
   was only described, and each one broke the panel
3. The method lives in the `shipstudio-site-to-code` skill: survey, settle the
   decisions in one batch, extract the design system from *computed* values,
   then one verified page before the rest. Tokens before pages is what makes
   the work converge; one verified page is what stops a bad structural decision
   being made twelve times
4. `site-fidelity.mjs` scores the pixel match at chosen widths. The score for a
   page is its **worst breakpoint, never a mean** — an average is precisely the
   statistic that hides a broken phone layout, and it caught one in four
   separate trial runs
5. `site-structure.mjs` says *what* differs, by reading both pages' computed
   styles. The score is a good regression signal and a poor diagnostic: one
   container 60px narrow shifts every image and lights up a tenth of the page
   while naming none of it
6. The panel reads the agent's own status file and its comparisons, and shows
   what is done, being done, not done, and waiting on the user — in that fixed
   order, present even when empty. **Resume** hands an interrupted migration
   back to a fresh agent and refreshes its tooling on the way

Full design, the trial results, and the bugs each rule came from:
[docs/site-migration.md](../../docs/site-migration.md).

## Remote Access Flow

Answers: **can I keep my agents going from my phone, and pick up exactly where they left off?**

1. An MCP server (`src-tauri/src/remote_access/`) binds loopback and is published by Tailscale Funnel on the user's *own* account at `/<slug>` (from `brand.json`; Ship Studio's is `/shipstudio`, so both can be on) — nothing passes through infrastructure we run. It is a separate server from the agent bridge, which must never be internet-reachable
2. Tools act on the *existing* agent tabs (backend PTY sessions, rendered through `vt100`) — not a parallel shell — so the conversation is waiting when the user is back. New work starts via `remote-start-agent` → `startInBackground` (spawn-with-prompt, never paste; the same command builder as a mounted tab, adopted by the project's tabs without switching the window). Screenshots are headless Playwright against the running dev server. Agent tools wait and answer `STATUS:` (read off the screen by `agent_state.rs`) … `NEXT:` (the step the assistant must take), so the assistant reports results instead of stopping at "sent"
3. The computer must stay on, and the UI says so first: keep-awake (`caffeinate -w`), opt-in lid-closed mode (`pmset disablesleep`), reopen-at-login, quit warning, and a sidebar indicator that turns amber on battery
4. Security rules — don't weaken without updating docs/remote-access.md: the token never enters the webview (masked; copied from Rust); text goes only to agent tabs, never shells, with `!`, non-allowlisted `/` commands and control characters refused; opening prompts can't start with `-` (`agentPromptArgs`); pushing needs a PIN the assistant never sees, with a lockout; every action is audited
5. Setup is complete when an assistant has *actually connected* (`ever_connected`), not when a link exists

Full design, the threat model, and what is and isn't verified: [docs/remote-access.md](../../docs/remote-access.md).

## Agents Flow

Answers: **can I run my work through a team of agents, the way I do in Grok Bot, but on the best model on my own machine?**

1. Agents is the primary view (`AppView` `'agents'`): launch and the end of onboarding land there (`postSetupViewFor` in `useAppSetup.ts`; a project window still opens its workspace), and Projects is the sidebar toggle or ⌘K. The Chief of Staff exists from first open (`ensure_main`) and its chat opens on a stored greeting (`CHIEF_GREETING`). The bell beside the sidebar toggle opens What's in flight, with how many agents need you; the Phone row at the foot of the sidebar is the companion app (remote access shows there only while on)
2. An agent is a registry entry plus a home folder: `CLAUDE.md` (instructions + a `## Memory` section it maintains) and `messages.jsonl` (what the user was shown). The chat log is ours, never reconstructed from Claude's transcript
3. Each turn is one engine process in the agent's home — `claude --print --resume`, Codex on its app-server (`exec` as the fallback), or `opencode acp`, chosen per agent (`agents/engine.rs`) — with the agent tools on the agent bridge at `/mcp/agent`, the caller named only by a per-turn bearer secret that never touches argv (`agents/reach.rs`). Turns may not write any `.git` or `.shipstudio` folder (deny rules / a Codex permissions profile / OpenCode's inline permissions). Text blocks become bubbles; tool calls update the "working" line and become the observed steps of the "what it did" timeline (`agents/work.rs`), stored beside the log, never in it. No process per idle agent
4. `message_agent` is asynchronous and capped at 6 agent-to-agent hops per user message. Creating and changing agents is Chief-only. Only the Chief pauses/resumes other agents, changes their routines and soft-deletes them (Recently deleted, 30 days; `agents/admin.rs`), never in a turn answering outside text, each action a line in both chats. No agent answers another agent's cards: admin agents were removed (17 Dec 2026), their tools answer one line and the old per-agent switch stays on disk, unread
5. Approvals: `acceptEdits` plus `--permission-prompt-tool` → an Allow / Deny card. Claude Code's ~60s MCP timeout is raised with `MCP_TOOL_TIMEOUT`, or a waiting card times out as "the tool is hanging"; never remove it
6. Import: from Ship Studio on this Mac (`agents/other_app.rs`, a read-only preview then a copy), or over Remote Access's `import_conversation` (`agents/connector.rs`): consent card, a sealed interview (`agents/interview.rs`), then one review card (`agents/review.rs`). Nothing becomes an agent until the user imports it; the main one merges into the Chief
7. Conversations (`agents/conversations.rs`): each its own session and chat, memory shared; the one `messages.jsonl` tags every line with its conversation (untagged = the first, so nothing migrates), sessions swap between turns, and New conversation (`agents_conversation_new`, also what Start fresh does now) never waits on a turn; the context meter shows only a reading the engine reported (`agents/context.rs`). Every turn has the engine's own compaction on and tuned, and past 70% the app tidies between turns: memory first, then compact (or start fresh where it can't), one quiet line (`agents/tidy.rs`; docs/agents.md, "Keeping context healthy")
8. Deliverables end on one result card (`agents/results.rs`, `share_result`): only files that resolve inside the home or a project, secret files refused, lists refused rather than trimmed, checks headed "It says it checked". Ask for changes revises it (v2, with what changed)
9. A bound agent's turn runs in its own copy (`agents/task.rs`: a locked worktree under `<projects root>/.worktrees/`, its own branch and dev port). Keep only into the branch it came from; a copy left unchanged is removed
10. Take over (`agents/takeover.rs`) claims the agent under the inbox lock: no turn starts, queued messages wait, routines due are skipped and recorded, until Hand back
11. Routines (`agents/schedule.rs`) and "When…" routines (`agents/watch.rs`, sealed by `agents/watch_seal.rs`): polling checks from this Mac, no webhooks; first check is a baseline, nothing fires twice, one firing at a time. A turn answering outside text can't write its own `CLAUDE.md` and needs a card to change the team
12. Usage (`agents/usage.rs`, `agents/quota.rs`): only what the engines report, never estimated; no reading, no line. A limit's pace (`agents/forecast.rs`) is an estimate, always labelled so and absent with too little history; the inventory is `agents/inventory.rs` (per-account readings in `agents/usage_plan.rs`), the tools `agents/usage_tools.rs`
13. The phone drives the same commands through the companion server (`src-tauri/src/companion/`): chats, approval and result cards, the timeline and starting things all work there (see docs/mobile.md)

Full design and limits: [docs/agents.md](../../docs/agents.md).

## Breakpoint Canvas Flow

1. "Every breakpoint" is the last option in the preview toolbar's viewport control — the same segmented control as the devices — or Cmd+K → "Show every breakpoint". A pane too narrow for the icon strip gets the same list from the overflow button beside refresh
2. Each frame shows its page IN FULL at its own device width. That should be impossible — an iframe's height is the viewport it reports — so the injected script makes the page believe it is on that device instead: viewport units rewritten, root height pinned (percentage chains), and `window.innerHeight` answered with the device (JS-driven sizing, which is otherwise a runaway)
3. Exactly one frame is active: interactive, editor-bound, inspected, and what screenshots crop to. `usePreviewEditorFrame` re-binds the editor hooks by changing the ref's object identity. What the others give up is only editability — **every** frame on a canvas holds still (`ss:canvas`), because a frame here is a whole page and an animation anywhere in it repaints the lot, forever; exempting the active frame alone doubled the preview's idle CPU on a real page. A frame nobody is in is additionally told it is a background tab (`ss:passive`): `hidden` is reported and its rAF clock suspended
4. Wheel and gesture events that land on a frame never reach the app — the injected script forwards zoom gestures up with their coordinates, and hands up any wheel the page has no scroll left to spend so it pans the canvas
5. The canvas itself does not scroll. A gesture moves a **camera** (`useCanvasCamera`) which writes one composited transform per animation frame and tells React only once the gesture settles; a native scroll container put position in `scrollLeft` and forced a full layout of four live pages on every event of a pinch. Frames are `scrolling="no"` — a frame's scrollbar is subtracted from the width its media queries are evaluated at, which flipped the 1024px frame below its own breakpoint and made it measure thousands of pixels too tall
6. Everything the canvas adds is off until `ss:canvas` arrives, so the ordinary single-frame preview costs exactly what it did before
7. Full design, including the measured performance numbers and the known limits: [docs/breakpoint-canvas.md](../../docs/breakpoint-canvas.md)

## Languages (Multilingual / i18n) Flow
1. Cmd+K → "Languages" opens `LanguagesModal` (`useModal('i18n')`)
2. `get_i18n_status` detects the framework path: Next.js Pages Router (built-in `i18n` in next.config), Astro (`i18n` in astro.config), or App Router via next-intl (`src/i18n/routing.ts`); App Router without next-intl gets a guided one-time agent setup
3. `set_i18n_config` surgically rewrites only the `locales` array and `defaultLocale` string (sibling keys preserved); unparseable/wrapped configs and non-string locale entries fail with a `Validation` error and the UI offers an AI fallback — config is never guessed at or destroyed
4. Every agent interaction (translate, setup, removal cleanup) goes through a prompt-review step: the user sees the exact prompt, then copies it or pastes it into the terminal (nothing runs until they press Enter)
5. The preview toolbar shows a locale switcher (`PreviewLocaleSwitcher`) when 2+ locales are configured; page selection preserves the active language
6. Removal only edits config — translated files stay on disk (and Astro keeps serving locale folders), so the UI warns and offers an AI cleanup prompt

## Conflict Resolution
- Conflicts detected via `git diff --name-only --diff-filter=U`
- ConflictedFile struct contains parsed conflict blocks with context lines
- User resolves conflicts in UI by choosing "ours" or "theirs" for each block
- Resolution written back to file, then auto-staged when all conflicts resolved
- Complete merge commits with message "Resolved merge conflicts via Ship Studio"

## Integration Status
- GitHub: Check via `gh auth status`
- Vercel: Check via `vercel whoami`
- Claude: Check via `claude --version`
