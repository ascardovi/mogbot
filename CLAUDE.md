# Mogbot Development Guidelines

> **Setting this up for a user?** Follow [docs/INSTALL.md](docs/INSTALL.md) step by step: every
> step has a command, a check and what to tell the human. Don't improvise the setup.

> **Start with [docs/MISSION.md](docs/MISSION.md), then [docs/ROADMAP.md](docs/ROADMAP.md).**
> **North star: extremely complex tasks, made extremely easy.** Agents do whatever it takes:
> they find access wherever it exists (connected app / Claude connector → CLIs and files on the
> Mac → the built-in agent browser → the user's Chrome via Claude in Chrome → search, scripts,
> other agents) and ask the user only when every route is exhausted, or before spending, sending
> or publishing as them, pushing, deleting their data, or touching credentials. When they go
> somewhere it is clear where and as whom. Every setting is changeable from chat. Judge every
> change by: does this make a hard task easier, with less of the user's attention?
> Mogbot is the app's name (it lives only in `brand.json`; see "Brand and identity"). It is
> the evolution of Ship Studio: an open-source app for running your own team of AI agents, on
> desktop and phone. Grok Bot's experience, on Claude Code, Codex or OpenCode on your own machine, with
> Ship Studio's project workspace underneath. Not a coding tool. Much of the codebase (and the
> patterns below) is inherited from Ship Studio and still carries its name in identifiers.

## Read before you start

This file is loaded into every session, so it holds only what always applies.
The rest is one file per subject: **read the one that fits before you change code.**

| Doing this | Read |
| --- | --- |
| Finding where something lives, adding a module or a Tauri command | [Architecture](docs/claude/architecture.md) |
| Writing or running tests, the harness, checking your own work | [Testing](docs/claude/testing.md) |
| Writing a component, hook, command or stylesheet | [Common Patterns](docs/claude/common-patterns.md) |
| Any recipe: a modal, a toast, a setting, a menu item, a Tauri command | [How to Do Things in Ship Studio](docs/claude/how-to.md) |
| Something behaves oddly on one platform or in one engine | [Known Gotchas](docs/claude/gotchas.md) |
| Cutting a release | [Releasing New Versions](docs/claude/releasing.md) |
| Changing how agents work | [docs/agents.md](docs/agents.md), then the part it names |

## Feature Overview

**Agents come first.** The app opens on Agents, and onboarding ends in a conversation with the
Chief of Staff (see "Agents Flow", [docs/agents.md](docs/agents.md)):

- **Chief of Staff** - Exists from first launch and speaks first (a stored greeting, no model turn). It creates, briefs, delegates to, keeps track of and deletes the other agents; you can talk only to it
- **Named agents** - Persistent, each a key (colourway, icon, a keyboard key; `agents/keys.rs`) with its own instructions, memory it maintains, routines, apps, and optionally a bound project. Each runs on **Claude Code, Codex or OpenCode** (chosen per agent; `agents/engine.rs`, `codex_app.rs`, `opencode.rs` over ACP) on this Mac, on the user's own accounts
- **Describe the agent you want** - New agent (desk and phone) and the Chief draft a whole agent from one prompt (`agents/draft.rs`, a sealed no-tools call): name, briefing, routines read by the app's own grammar, apps it will need; one review, then Create
- **Approvals** - Anything consequential (spending, sending, changing what others see) arrives as an Allow / Deny card; secrets go into a masked card and the Keychain, never the chat. Every waiting card is in one queue, **Needs you** (`NeedsYouQueue.tsx`), one at a time, go-live cards first and grouped by job; a chat shows one card as itself and two or more as one "Waiting on you" line
- **Logins** - One login card (`request_login`): Connect (its own OAuth, a claude.ai connector, or `gh`), else Use my browser (Claude in Chrome; sends ask unless the agent's Independence covers them, paying always asks), else an API key; never a password. Givable entirely from the phone, the token always in the Mac's Keychain; per-agent grants, "What it can reach", and "What your team needs" by service (docs/agents.md, "Logins")
- **This Mac's apps** - Calendar, Reminders, Contacts, Notes and Messages as agent tools, one Allow per app per agent (`agents/mac_apps.rs`)
- **Result cards** - A finished piece of work comes back as one card (`share_result`): files and links, before/after, "It says it checked" and what wasn't verified. **Ask for changes** makes a new version
- **Blocks** - An agent answers with UI when it says it better (`show`, `agents/blocks.rs`): charts, tables, tiles, checklists, a comparison with "Pick this", quick replies, a short form and more. Data only, checked on the Mac (no HTML, no secrets or codes in forms), drawn alike on desk and phone (`companion-protocol/src/blocks.ts`); an answer after outside text is staged in the composer, not sent
- **A living page per conversation** - One page pinned above the chat (desk and phone) that the agent and that conversation's routines keep current with `page`: blocks patched by id, every version kept with what changed; outside text changes it only through a card (`agents/page.rs`)
- **A copy per task** - A project-bound agent works in its own git worktree, never the user's folder; its card offers Keep changes / Review changes / Preview / Discard
- **Take over** - Drive an agent's own engine session in a terminal, then Hand back (`agents/takeover.rs`)
- **"What it did"** - A folded timeline under each reply: observed steps and honest outcomes in plain labels, screenshots, live while the turn runs; a kept step opens its exact command
- **Several conversations, one memory** - A list per agent (the chat header's switcher, desk and phone), each its own engine session, one turn at a time per agent (`agents/conversations.rs`). On your own message: Edit and resend, Fork from here, Rewind to here; what's passed over folds, never deleted, and work done outside the chat isn't undone (`agents/rewind.rs`). A context meter shows only what the engine reported
- **One briefing, one tool list** - Every agent, the Chief included, gets the same short briefing (`prompts::BRIEF`: its own task list and sub-agents, ask a teammate with `message_agent`, finish in the turn, check before "done") and the same tools; the Chief's section and tools go on top. The roster, `team_lookup`, the app's task list and terminal-session tools are retired; a call to a retired tool gets one line saying what replaced it (`mcp::retired`)
- **Rooms** - One thread with 2–6 agents: @one, @everyone or the room's lead; members ask each other with `message_agent` (answered in the room) or hand over with an @mention, at most 8 agent turns per message. A thin layer on the runner: each member answers in a conversation of its own for the room, so approvals, parked steps, questions and independence work as in a chat (`agents/rooms.rs`)
- **What it knows how to do** - After a task the app saw take real effort, an agent can save how it did it as a skill (`save_skill`): per agent Automatically / Ask me / Off, scrubbed, always a card after outside text (`agents/skills_learn.rs`)
- **Usage** - Each account's limits read every 10 minutes without a turn (`agents/usage_read.rs`), shown only as the engine reports them and totalled across accounts (`agents/compute.rs`); estimates are labelled. Accounts run in the user's order and a turn moves to the next when one is out (`agents/wallet.rs`), then to the other engine if the user says so (`agents/crossover.rs`). The user's word is **refill**; "reset" stays in code. (Usage modes, forecasts, "Where it went" and "Ideas for leftover usage" were removed on 17 Dec 2026)
- **Routines** - On a schedule (one picker on desk and phone), in steps with "your OK first" between them (`agents/routine_steps.rs`), or **"When…"** something happens: GitHub mentions/assignments, new files in a folder, a new email in Mail or a text in Messages on this Mac (`agents/watch_mac.rs`), or a sealed connector check; set up and changed from desk or phone, capped, asking before they change the team (`agents/watch.rs`)
- **Morning brief** - Once a day at the user's time the Chief posts what the team did, what waits, what runs today and how much room is left, composed from the app's records with no model turn (`agents/brief.rs`)
- **Notifications** - macOS notifications and the Dock badge when an agent needs you, the same alerts to a connected phone; an approval is never held by burst caps or quiet hours (`agents/notify.rs`, Settings → Notifications)
- **Nothing goes silent** - A panicked, stopped or cut-off turn always ends in a line saying so, and delegators are told. The app can't go quiet either: readers never wait on the registry's one writer (`agents/store_lock.rs`), phone requests are bounded and answer "busy" instead of hanging (`companion/server.rs`), and a watchdog logs a hung phone server or bridge (`watchdog.rs`)
- **Phone** - The companion app (`mobile/`, [docs/mobile.md](docs/mobile.md)) is the way in away from the desk: chats, Catch up, approvals (also from the Lock Screen), result cards, living pages, the timeline, rewind and edit, starting things (new agents, routines and "When…" routines, voice messages, Send to agent), Listen, Talk (a hands-free voice loop with an agent; approvals still take a tap) and Siri. It pairs by QR and talks to this Mac over the user's own Tailscale. No App Store build yet: built with Xcode or run in Expo Go
- **Import** - From Ship Studio on this Mac (a preview, then a copy), or from Grok Bot or any other assistant over Remote Access: a sealed interview that ends on one review card in the Chief's chat; or, with no Remote Access, an export file or folder (Grok Bot, OpenBot, OpenClaw, Hermes) or a reply pasted back (`agents/import_export.rs`)
- **Settings** - A window of its own (`dashboard/SettingsModal.tsx`): a section list (Agents, Independence, Accounts & usage, Phone, Notifications, Chrome, then Projects, Appearance, Advanced; `lib/settingsPages.ts`), each page reachable from ⌘K, a chat note's button and the Chief (`open_settings`). **Independence** is one idea with one name and one control, the four-stop slider, everywhere
- **One look** - Every non-message surface is a Line, a Card or a Bar; affirmative answers are neutral, never accent; one word per idea (Routines, refill, Needs you; see [docs/agents.md](docs/agents.md), "Lines, cards and bars"), on desk and phone

**Projects underneath.** When work becomes a site or an app it lives in the workspace inherited from Ship Studio, which agents create, run sessions in and push from (with approval):

- **Project Management** - Templates (web + mobile starters), GitHub import, external local folders, dashboard folders; each card and row says which agents work there (`dashboard/ProjectTeam.tsx`)
- **Sessions** - Claude Code, Codex or OpenCode in the workspace's Session panel: multi-tab, side-by-side panes, kept hot when switching projects
- **Flexible Panels** - Every panel can be docked anywhere in the rail, floated, or moved across the preview; remembered per project (see `docs/flexible-panels.md`)
- **Live Preview** - Responsive breakpoints, zoom, fullscreen, locale switcher, and the breakpoint canvas showing every breakpoint at once (see `docs/breakpoint-canvas.md`)
- **Visual Editing** - Point-and-click edit mode with a pinnable editor panel and an element tree
- **Mobile App Preview** - Build and mirror Expo / React Native / Flutter apps on the iOS simulator
- **Git** - Branches, PRs with generated titles/descriptions, visual merge-conflict resolution, snapshots (rewind)
- **Hosting Status** - Whether *the pushed commit* deployed on Vercel, Cloudflare Pages or Netlify, with the build error when it didn't (see "Hosting Flow")
- **Site Migration** - Rebuild a live URL here, measured page by page against the original (see `docs/site-migration.md`)
- **Assets, Skills & MCP, IDE integration** - As in Ship Studio (the plugin system was removed; a Ship Studio project's `.shipstudio/plugins/` folder is left on disk and ignored)

**Across both:** the Cmd+K palette (every feature registers there), the macOS menu bar and Dock menu (`app_menu.rs`, `dock_menu.rs`: every item works where you are or is greyed out, every key is also in ⌘K; [docs/keyboard-shortcuts.md](docs/keyboard-shortcuts.md)), light and dark themes on desktop and phone, multi-window, and **Remote Access** — driving your agents from another MCP-capable assistant (Grok, Claude, ChatGPT…) over your own Tailscale Funnel (see "Remote Access Flow"). For the phone, the answer is the companion app; Remote Access answers a different question. Telemetry, issue reporting and the template catalogue are off until `brand.json` names an endpoint for them; updates come from the public releases repo (see "Releasing New Versions"). The app ships for macOS, Windows and Linux.

**Compatible with Ship Studio, both directions:** the `~/ShipStudio` projects folder and the in-project `.shipstudio/` format are shared, so either app opens the other's projects; app state is this app's own, so both run side by side.

## Core Principles

### Never Assume Data
- **Only display data that is reliably known** - never construct, guess, or infer values
- If data isn't available, either:
  1. Don't show that field at all
  2. Show a clear "unknown" or neutral state
  3. Redesign the UI to not need that data
- Example: Don't construct URLs like `https://{project-name}.vercel.app` - only show URLs that were explicitly returned from an API or saved from a real operation
- This prevents confusing users with incorrect information

### Keep the user guide current
- Any change users can see updates the matching page in docs/guide/ in the same commit.

### Data Storage
- Project metadata is stored in `.shipstudio/project.json` within each project
- This file stores: last_opened timestamp, and the project's hosting link (provider, project id, scope)
- Schema v4 replaced the old `publish` block (staging/production URL + state + timestamp). It carried
  no commit SHA, provider or deployment id, so it could not say *which* push it described — and it was
  written from assumption rather than from a provider's answer. Deployment state is not cached in the
  repo at all now; it is fetched per commit into a short-lived in-memory cache
- Provider links are read from the CLIs' own files (`.vercel/project.json`, `.netlify/state.json`) or
  set explicitly by the user; a link is never inferred from a folder merely existing
- Only trust data that was explicitly saved - don't infer state from file existence alone

### Brand and identity (`brand.json`)
- The app's name, slug, bundle id, URL schemes, app-support folder name and every external link
  live only in the repo-root `brand.json`. Frontend: `src/lib/brand.ts`. Rust: `src-tauri/build.rs`
  generates `src-tauri/src/brand.rs`'s constants (`brand::NAME`, `brand::app_support_dir()`,
  `brand::logs_dir()`, `brand::keychain_prefix()`, `brand::scoped()`, `brand::links::*`). Never
  hardcode the name; never make it prominent in the UI
- Every link is nullable. Null turns the feature off and the UI hides it (issue reporting,
  template gallery, community CTAs, updates, version rewind, phone install, PR footer,
  telemetry). Telemetry keys/DSN are compile-time: null means nothing is sent
- **Renaming** (`previous` in `brand.json`: the name, slug, identifier and appDirName before the
  last rename; Mogbot was Dashbot). On first launch under the new name
  `brand_migration::run_at_startup` (first thing in `lib.rs`, before logging) moves the old
  app-support, log, `~/.<slug>` and webview folders and the reopen-at-login item, leaves links at
  the old app-support and `~/.<slug>` paths, rewrites old absolute paths in `agents/*.json` and
  agents' `CLAUDE.md`, and writes a marker; never while the old app runs, never over a non-empty
  new folder. Keychain items are carried on first read (`keychain`, "Carrying secrets over a
  rename"); the old Funnel mount, Chrome host manifest, bundled-skill copies and preview MCP name
  are each handled where they live. Rename by changing `brand.json` and moving the
  old values into `previous`; never hardcode an old name
- **Ours** (derived from the brand, so this app and Ship Studio run side by side): app-support dir
  (app state, pins, agents, companion build, remote access, bridge token), logs, keychain
  prefixes, `~/.<slug>/` account homes, deep-link + pairing schemes, companion tailnet port,
  Funnel mount path, the preview MCP server name, bundled skill folder names, the reopen-at-login
  LaunchAgent label (`<identifier>.reopen-at-login`), the phone self-build ids
  (`<companion.bundleId>.<hex>` / `.self`), temp names
- **Shared compat** (deliberately unchanged, so the two apps open each other's projects):
  `~/ShipStudio`, in-project `.shipstudio/`, `.shipstudio-team/` + the `shipstudio-team`
  branch, the commit-guidance marker, the `Made-With` trailer *key* (its value names only the
  agent, never the app). Ship Studio's plugins are not loaded here: its in-project
  `.shipstudio/plugins/` folders are ignored, never read or deleted
- **Shared state files** in `~/ShipStudio/.shipstudio/`, read and written by both apps:
  - `folders.json`, `external-projects.json`, `attached-libraries.json` — one dashboard
    organisation, whichever app you open
  - Ship Studio's `workflows-state.json` and `workflow-claims/` sit beside them. This app no
    longer has Workflows or the Inbox (agents' routines and "When…" routines do that job), so it
    never reads, writes or deletes them, nor the `.shipstudio/workflows/*.md` files in projects;
    Ship Studio keeps running them
  - **Read-modify-write risk:** each app serialises its own writes with an in-process lock only.
    Two apps writing the same file at the same moment can drop one write (a folder move). Writes are atomic renames, so the file is never corrupt, just occasionally stale.
    Don't add a new shared file without accepting that, or adding a cross-process lock
- **Read-only from Ship Studio:** with no projects folder set here, the Default workspace starts
  at the folder Ship Studio's Default workspace uses (read from its `app_state.json`, never
  written; `utils::ship_studio_projects_root`). Agents → Import → "From Ship Studio" copies its
  agents in (`agents/other_app.rs`, `OTHER_APP_NAME` is the one place the UI gets its name):
  read-only on its side, secrets never copied, routines arrive paused (see docs/agents.md)
- **Each other's agents:** both apps' preview MCP servers are registered in shared agent configs.
  Agents we spawn are told to ignore Ship Studio's (`preview_isolation.rs`: Claude
  `--disallowedTools=mcp__shipstudio-preview`; Codex `-c mcp_servers.shipstudio-preview.enabled=false`
  only when it's configured). Its registration is never removed. Bundled skills: when Ship
  Studio's `shipstudio-<name>` copy is installed, ours isn't
- Files that can't import brand.json carry checked copies: `pnpm check:brand` (CI) verifies
  tauri.conf.json / Cargo.toml / package.json identity (and that `plugins.updater` exists exactly
  when `links.updates` is set), the phone build's `COMPANION_BUNDLE_ID` handoff, and regenerates
  `packages/companion-protocol/src/brand.gen.ts` and `index.html` with `--write`

## Security model

The short version; each line links where the detail and the threat model live. Don't weaken any of
these without updating that doc.

- **Logins never carry a password.** Tokens only in the Keychain (`<slug>-connection-<id>`), reaching a turn through its 0600 config file or its environment, never argv, a log or the phone; the phone may run a provider's sign-in sheet but gets only the URL and a one-time code, relayed once to the Mac that holds the PKCE verifier (`agents/login_relay.rs`); read grants refuse writes and full grants ask for every write ([docs/agents.md](docs/agents.md), "Logins", "Threat model additions")
- **Approvals are the wall, and never stop the work.** A call that asks waits a 20 s grace, then is parked: the turn carries on, the card stays a day, a late Allow runs exactly it in its conversation, and a hand-off ends on one go-live card where the user asked (`runner/parked.rs`). No agent answers another agent's cards: every card is the user's, or covered by the asking agent's own independence level, rules or plan (admins were removed, 17 Dec 2026). Agents run in `acceptEdits`; everything else goes through the
  approval broker (`agents/broker.rs`), which trusts only a live turn's `?turn=` id and stops a turn
  that reports `bypassPermissions` ([docs/agents.md](docs/agents.md), "Approvals"). Every card
  answer, from any device or path, first takes the card's claim (`agents/answer_gate.rs`): exactly
  one answer acts, the rest get "Already answered: <winner>" ("One answer per card"). The only
  cards answered for the user are ones their independence level covers (a four-stop slider shown as
  Careful, Steady, Bold, Unleashed; stored as `often`, `judgement`, `go_hard`, `full_send`, which
  never change; `mcp::decide`, for
  every engine alike; each agent's own level, else the team's, `policy::chosen_level`, and a job
  another agent handed it runs at the lower of the two agents' levels (`runner::switchboard`);
  raising one from chat is a card, lowering applies with a line; outside text stays capped;
  the Chief offers a change once a day per agent when the user sounds fed up, `agents/level_hint.rs`): reads at "Steady" (`agents/autoallow.rs`, an
  allow-list), and at "Bold" everything except a short ask list (`agents/go_hard.rs`): pushing,
  `gh` writes, publishing, production deploys, sending mail/messages, live payments, network writes
  off this Mac, `sudo`, `rm -r` outside projects/agent homes/temp, credentials, shell profiles,
  launch agents and system tools; in the browser, the final send click, uploads and scripts that
  submit or post. At "Unleashed" (`go_hard::spends`, never for outside text) everything runs
  except spending money (the owner, 18 Nov 2026: "do anything except spend money"): credentials,
  deleting for good, pushing to production and system changes run too, with a warning when it's
  turned on. A turn answering outside text at "Bold" also asks for any network write and for
  packages fetched by name. Each
  auto-answer leaves a line in "What it did" ("How much agents do on their own"). One Allow on
  an `ask_plan` card (or the user's typed yes to a plan just listed) covers exactly the listed
  actions, by kind and target (in the user's Chrome, every step on the target's pages), for an
  hour, for that agent and those it delegates to, outside text read or not and past the outward
  hold; never the floor (money, credentials, `sudo`, deletes, force pushes, system persistence)
  (`agents/plan_grant.rs`; docs/agents.md, "One yes for the whole plan"). Secrets go
  into the Keychain through a masked card, never the chat ("Secrets"). "You can always do those" in chat becomes a rule only through `remember_permission` (`agents/remember.rs`): a live turn whose latest input the user typed in that chat, the scope of a card it showed, and never Bold's floor (`go_hard::floor`) ("Said in chat")
- **"Bold" hardening.** No request goes through on its own with a secret in its address, query
  or headers (`agents/egress.rs`). After a turn reads outside content (web pages and search
  results, issue/PR comments, a PR, issue, diff or run log not by the `gh` user, scripts that
  fetch, Mail and Messages on this Mac, mail and chat through connections, other sites in the
  browser; a denylist, so incomplete by design, docs/agents.md "Other programs that fetch"),
  network writes to another host and packages new to the project ask for the rest of that
  conversation, since what it read stays in the engine's context on the next turn
  (`agents/exposure.rs`, `agents/installs.rs`; a new package is remembered once allowed). Network
  reads, `gh` reads, local work and scripts (renders, headless Chrome on `file://`), builds,
  project installs, dev servers and here-document scripts carry on without a card
  (`go_hard_hardening_tests.rs`). A script's code (here-document, `python3 -c`, a file it just
  wrote) that writes to the network off this Mac asks at Bold like `curl -X POST`
  (`go_hard::code_sends_off_mac`); quoted text no program runs as shell (`echo`'s text, a commit
  message, non-spawning inline code) is not read as commands (`go_hard_local_scripts_tests.rs`). A
  script file it wrote in the last 30 minutes is judged by its text when it runs (older ones run
  unread); comments run nothing; reading profiles and cargo/npm/git config runs, writing them asks
  (`go_hard_script_files_tests.rs`)
- **Your Chrome through our own extension** (`user_chrome/`, off by default): a Unix socket, never a port; the native host is the app's own binary and only our extension id starts it; app and host prove a per-launch token to each other; the extension relays only the page logic's CDP methods and expressions, in tabs the agent opened; `browser_gate` decides every call as for Claude in Chrome, any engine ([docs/design/own-browser-layer.md](docs/design/own-browser-layer.md))
- **Agents never hold an app's token.** A connection made on a login card is reached through the
  bridge's relay (`agents/conn_relay.rs`), which adds the Keychain token and enforces the grant
  for every engine ([docs/agents.md](docs/agents.md), "Grants, read vs send, and turns")
- **Just try, then one ask.** `request_login` runs the access chain first (a connection, this
  Mac's sign-in, the user's browser), dedupes asks team-wide and allows one at a time; imports ask
  for nothing up front ([docs/agents.md](docs/agents.md), "Just try first", "Checking what your
  team can already reach")
- **The browser is the user.** Claude in Chrome only after the guided setup verified it, per
  agent, never for outside-text turns; reads on the agent's own sites are free, anything else asks
  ([docs/agents.md](docs/agents.md), "Your browser")
- **Outside text is sealed.** Connector imports and "When…" checks run in a sealed headless call
  (no shell, no files, no web; read-only app tools only). Mail and Messages "When…" sources
  arrive as outside text, and a turn answering it can't write its own
  memory, change the team, its living page or its skills without a card, nor ask the user to step
  in; an answer from a block after outside text is staged, not sent ([docs/agents.md](docs/agents.md),
  "When… routines"; [docs/remote-access.md](docs/remote-access.md), "Importing agents as a
  conversation")
- **The webview never loads untrusted content.** One strict sanitizer for agent HTML,
  images shown as link chips, a navigation guard, preview text reaching an agent only through a
  confirmed chip, an open allowlist for agent files (see "What stands in for a CSP" below)
- **The phone pairs to *your* Mac.** The Mac proves its pinned Ed25519 identity (Keychain) before
  the phone sends any secret; every pairing is confirmed on the desk; tokens are stored hashed;
  per-device and per-source limits bound what a stranger can cost
  ([docs/mobile.md](docs/mobile.md), "Pairing", "Auth, revocation and audit")
- **Remote Access** is a separate server from the agent bridge (which is loopback only): masked
  token copied from Rust and kept in the Keychain, text only to agent tabs, push behind a PIN the assistant never sees,
  everything audited ([docs/remote-access.md](docs/remote-access.md), "Security")
- **Hardening on foundation:** per-turn bridge secrets never on argv (`agents/reach.rs`), agent
  writes to `.git` / `.shipstudio` denied, a file call through a symlink judged where it lands
  (`agents/links.rs`, every engine; a dangling link always asks), OpenCode's own config can't
  loosen a turn (`opencode.rs`: no LSPs or formatters, `OPENCODE_PERMISSION` dropped), consent before installing or running a project's own
  scripts (fingerprinted; installs use `--ignore-scripts` until approved), Keychain items copied to
  app-owned `#v2` entries and verified before a legacy one is removed

## Patterns That Are "Out"

These patterns existed in the pre-refactor codebase and are deliberately
avoided now. New code that re-introduces any of them will get caught by
CI (`pnpm check:patterns`, `pnpm check:loc`) and/or a reviewer.

- **Hand-rolled modal overlays** — use `<ModalFrame>`. Re-implementing ESC / click-outside / z-index fights is how accessibility regressions creep back in.
- **Per-domain button classes** (`publish-btn primary`, `rewind-btn`, `xyz-submit`) — use `<Button variant="…">`. Fragmented button CSS is how the design system dies.
- **`isLoading`/`error`/`data` state triples in components** — use `useAsyncState` or `useInvoke`. Hand-rolled triples forget mount guards, forget `finally`, and drift.
- **`onToast?:` prop chains** — use `useOptionalToast()` from `contexts/ToastContext`. Prop drilling for cross-cutting UI.
- **`show*` / `open*` / `close*` state in App.tsx** — use `useModal('id')` from `contexts/ModalContext`. Modals read their own state.
- **Raw `navigator.clipboard.writeText` in components** — use `useCopyToClipboard`. Centralizes error handling and the "copied!" flag.
- **Raw `setInterval` polling** — use `usePolling`. Handles backoff on error and teardown.
- **`Result<T, String>` on `#[tauri::command]` entry points** — use `Result<T, CommandError>` from `src-tauri/src/errors.rs`. String errors can't be discriminated by the frontend.
- **Bare `.output().await` on network CLI calls** — use `run_with_timeout` from `src-tauri/src/external_command.rs`. Unbounded CLI calls can hang the UI forever.
- **A panel that positions itself** — a `position: fixed` panel with its own drag, or a `grid-template-columns` rule naming panels in a fixed order. Three optional side panels needed eight of those rules plus seven toolbar overrides, and that set of selectors *was* the layout, which is why nothing could be rearranged. Use `DockablePanel` with a `dockSlotId`.
- **Raw hex colors, raw px spacing, raw z-index numbers in CSS** — use the manifest-ordered token layers under `src/styles/global/`. Adding a new value? Add it to the correct layer first.

