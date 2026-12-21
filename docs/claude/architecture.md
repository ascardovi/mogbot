# Architecture

## Backend (Rust/Tauri)
- Commands are organized in `src-tauri/src/commands/` by domain (git, vercel, github, etc.)
- Command registration is in `src-tauri/src/lib.rs`
- Commands validate paths to ensure they're within `~/ShipStudio` directory
- Git operations use the `git` CLI with TTL-based caching (`src-tauri/src/cache.rs`)
- Vercel operations use the `vercel` CLI
- Structured logging via `tracing` crate, logs stored at `~/Library/Logs/<appDirName>/` (from `brand.json`)

### Command Modules
Command modules in `src-tauri/src/commands/`. Domains with submodules are directories:
- `git/` - Git operations (branches, status, stash, sync) with TTL caching
- `health/` - Project health checks (dependency audit, diagnostics)
- `hosting/` - Native hosting status: per-provider adapters (Vercel, Cloudflare Pages, Netlify) over one provider-agnostic model, plus credential discovery, commit lookup and build logs
- `ide/` - VS Code/Cursor launch, preview screenshots
- `projects/` - Project CRUD: detection, metadata, dev-server config, pins, sessions, templates, UI state, window registry
- `pty/` - Pseudo-terminal spawn/stream for the embedded agent terminals
- `setup/` - First-run onboarding: install, auth, status checks, mock/force modes
- `skills/` - Agent skill search and install

Single-file domains:
- `agent_bridge.rs` - Commands for the agent preview bridge (the loopback MCP server in `src-tauri/src/agent_bridge.rs` that lets the workspace agent read the preview's console/network/DOM, navigate it, and take screenshots)
- `agents.rs` - Agents mode commands (overview, messages, send, create/update/delete, approvals, focus). The engine is `src-tauri/src/agents/`
- `agents_desk.rs` - Desk-only views: a step's exact command, what a turn was told, Pause/Resume all routines, Open logs (docs/agents.md, "Under the hood, desk only")
- `agents_usage.rs` - Settings → Accounts & usage: the capacity inventory
- `ai.rs` - AI-powered PR title/description generation via the agent CLI
- `analytics.rs` - PostHog event tracking (API key stays in Rust; see `docs/analytics.md`)
- `assets.rs` - Assets panel file management (configurable root, default `/public`)
- `attached_libraries.rs` - Shared libraries registry (per-workspace local folders surfaced to agent sessions via the agent's additional-dir flag, e.g. Claude Code `--add-dir`)
- `claude.rs` - Claude Code binary detection and version checking
- `companion.rs` - The Phone panel's commands (on/off, pairing code + QR, Allow/Deny, revoke). The mobile companion server itself is `src-tauri/src/companion/` (see `docs/mobile.md`)
- `code.rs` - Code mode (in-app file browsing/editing)
- `conflicts.rs` - Merge conflict detection, parsing, and resolution
- `edit.rs` - Visual editor backend (mutations, committing edits back to source)
- `env.rs` - Environment variable management
- `external_projects.rs` - Registry for projects outside `~/ShipStudio`
- `folders.rs` - Dashboard project folders
- `github.rs` - GitHub CLI integration (auth status, push, remote management)
- `i18n.rs` - Multilingual config management (Next.js Pages i18n, Astro i18n, next-intl routing.ts) via conservative string surgery — fails with Validation errors instead of guessing
- `mcp.rs` - MCP server configuration for agents
- `migration.rs` - Site migration: scaffolds a project to have a live URL rebuilt into it, writes the measuring tools into `.shipstudio/fidelity/`, and reads back the agent's status and its comparisons (see "Site Migration Flow")
- `mobile.rs` - Native mobile app preview (Expo / React Native / Flutter): simulator boot, build, launch, mirror
- `monorepo.rs` - Workspace detection for pnpm/yarn/npm monorepos
- `proxy.rs` - Preview proxy control (the proxy itself lives in `src-tauri/src/proxy/`)
- `pty_session.rs` - Long-lived backend-owned PTY sessions (e.g. mobile builds)
- `publishing.rs` - Pushing the current branch to origin, and the git-push error taxonomy
- `pull_requests.rs` - PR listing and creation via `gh` CLI
- `remote_access.rs` - The Remote access modal's commands (status, enable, projects, push PIN, copy link from Rust, audit). The server itself is `src-tauri/src/remote_access/`
- `settings.rs` - App-level settings persistence
- `snapshots.rs` - Project snapshots / backups (rewind)
- `static_server.rs` - Static file server for plain HTML projects
- `support.rs` - In-app support requests
- `templates.rs` - Project template export/extraction
- `window.rs` - Window management helpers

## AI Features
- PR title/description generation using Claude CLI (`src-tauri/src/commands/ai.rs`)
- Frontend wrapper in `src/lib/ai.ts`
- Uses `find_claude_binary()` to locate Claude Code installation
- Gathers git diff, commit messages, branch name, and diff stats as context
- Implements 40KB max diff limit with intelligent truncation at newline boundaries
- Prompts Claude to respond in structured format (`TITLE:` / `DESCRIPTION:`)

## Frontend (React/TypeScript)
- Components are in `src/components/`
- Lib functions (Tauri invoke wrappers) are in `src/lib/`
- Main app state is managed in `src/App.tsx`
- Polling uses exponential backoff (`src/lib/polling.ts`)
- Structured logging via `src/lib/logger.ts`

### Components Structure
`src/components/` is organized by domain — new components go in the matching folder:
- `dashboard/` - Home screen: project list/grid/cards, folders, create/import flows, settings, changelog
- `workspace/` - Workspace shell: WorkspaceView, header/sidebar, modals wrapper, the panel rail (`WorkspaceDock`, `WorkspaceLayoutMenu`), compact mode, assets panel
- `terminal/` - Agent/build terminals, dev-server logs/status, dev command modal
- `preview/` - Live preview, browser tools, device mirror (mobile), locale switcher, screenshots
- `branches/` - Git/branch UI: branches/PR tabs, conflict resolution, diff, publish controls, GitHub button
- `code/` - Code mode: viewer, file tree, code tab, health panel
- `hosting/` - The Push popover's Hosting section: the fixed-geometry row, the address rows, the connect and link-picker flows, and the Deployments panel
- `extensions/` - Agent extensions: the Skills and MCP modals and their shared layout parts
- `agents/` - Agents mode: the full-window chat (sidebar, conversation, approval cards, avatar, create/edit and import dialogs)
- `migration/` - Site migration: the URL tab in New Project, the phase rail, the four-part status, the fidelity matrix and the comparison viewer
- `remote/` - Remote access: the modal (five-step setup, then the live view) and the sidebar indicator
- `shopify/` - Shopify theme setup and store modal
- `primitives/`, `icons/`, `setup/`, `edit/`, `support/`, `CommandPalette/`, `import-project/` - pre-existing groups
- Root holds only cross-cutting files: ErrorBoundary, UpdateBanner, EducationOverlay, ConnectOverlay, AppGlobalModals, HelpModal

Shared icons are imported from `@/components/icons`, never from an internal icon module or a raw
SVG asset. Static inline SVG is prohibited in feature components; use the shared icon modules or
`src/assets/graphics/` for feature artwork. The marked dynamic exceptions, `BranchGraph.tsx`,
`AgentKey.tsx` (an agent key's legend, drawn from the icon registry shared with the phone) and the
agents' chart blocks (`blocks/BlockChart.tsx`, `blocks/BlockParts.tsx`'s sparkline), are the only inline SVG. See [Icons and SVG graphics](../../docs/design-system.md#icons-and-svg-graphics).

When a request adds an icon to a feature, always follow
[Importing a new icon](../../docs/design-system.md#importing-a-new-icon): process files from the temporary
`src/assets/icons/import/` inbox, convert UI artwork colours to `currentColor` without changing
transparency, move the finished asset to its owned location, register a semantic `createIcon`
export in the correct category, consume it through `@/components/icons`, and validate it.

### Frontend Libraries
Key modules in `src/lib/` (not exhaustive — `ls src/lib` for the full list):
- `agents-management.ts` / `agent.ts` - Agent CLI detection, install state, default-agent selection
- `agents.ts` / `agentsStore.ts` - Agents: types mirroring `src-tauri/src/agents/`, invoke wrappers, chat grouping, and the event-driven store
- `agentBridge.ts` - Frontend half of the agent preview bridge: executes forwarded MCP tool calls against the inspect store / preview and registers the server with the agent CLI
- `ai.ts` - AI generation wrapper for PR descriptions
- `analytics.ts` - PostHog event wrapper (every event documented in `docs/analytics.md`)
- `assets.ts` - Asset management (list, upload, delete; configurable assets root)
- `attached-libraries.ts` - Shared libraries (list/add/remove, scoped to the active workspace; `attachedLibraryDirs` feeds the terminal's `--add-dir` wiring)
- `backups.ts` / `snapshots.ts` - Snapshot create/restore (rewind)
- `branches.ts` - Branch operations and PR status management
- `claude.ts` - Claude Code detection and availability checking
- `conflicts.ts` - Conflict resolution operations
- `edit.ts` / `editControls.ts` / `inspectStore.ts` - Visual editor state and iframe protocol
- `errors.ts` - TypeScript mirror of `CommandError` + `asCommandError`/`formatCommandError` helpers
- `external-projects.ts` / `folders.ts` / `pins.ts` - Dashboard organization (external repos, folders, pinned rail)
- `fonts.ts` - Font loading utilities for the terminal
- `git.ts` - Git operations wrapper (status, commits, branches)
- `github.ts` - GitHub operations (auth, push, clone) and publishing flow
- `hosting.ts` / `hostingCopy.ts` - Hosting: the TS mirror of the Rust model, the invoke wrappers, the `deriveSectionState` reducer, and every user-facing string in the section (written to fit a 184px column — see the Hosting Flow)
- `i18n.ts` - Multilingual support: status/config wrappers, full-ISO language search, locale path helpers for the preview switcher, and agent prompt builders (translate, App Router next-intl setup, removal cleanup)
- `logger.ts` - Structured frontend logging
- `mcp.ts` / `skills.ts` - Agent extensions (MCP servers and skills)
- `migration.ts` - Site migration: the phase/status model the panel renders, the fidelity types mirroring the capture script's report, and the prompts handed to the agent at creation and on resume
- `remoteAccess.ts` - Remote access: TS mirror of the status, the stay-on checklist, setup steps, live state and audit wording
- `mobile.ts` / `androidMirror.ts` - Mobile app preview and device mirror
- `workspaceLayout.ts` / `workspaceLayoutStore.ts` / `dockDrag.ts` - Flexible panels: the layout model and its pure moves, the per-project + default persistence, and the pointer-to-drop-target maths — see `docs/flexible-panels.md`
- `previewCanvas.ts` - Breakpoint-canvas geometry and zoom maths (layout, fit scale, device heights, mount window, pointer anchoring) — see `docs/breakpoint-canvas.md`
- `polling.ts` - Exponential backoff utilities for async operations
- `project.ts` - Project metadata and file operations
- `promptHandoff.ts` (+ `hooks/usePromptHandoff.ts`) - The one-slot queue that carries a prompt (a site migration's brief) into a new agent tab once its project is open: spawn-with-prompt, never paste
- `formatAgo.ts` - Relative times ("18m ago") for list rows and chat lines
- `projectSessions.ts` / `sessionRegistry.ts` / `ptySession.ts` - Hot project sessions (backend authority + frontend mirror)
- `setup.ts` - Setup wizard step definitions and integration status
- `terminalLinks.ts` - Clickable URLs in terminals (web-links addon)
- `updater.ts` - Auto-update functionality and version checking
