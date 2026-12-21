# Testing

## Looking at the UI (do this before guessing)

You can see this app. `pnpm harness` boots the **real** frontend in a browser
against a fixture backend, and `scripts/harness-capture.mjs` screenshots any
state — no Tauri build, no particular machine state, no third-party accounts.

```bash
pnpm harness &                          # 127.0.0.1:1425
pnpm harness:capture                    # ~70 PNGs + harness/shots/report.md
```

Use it whenever the question is "what does this look like", "did my change
render", or "what happens with an empty/failed/expired state" — those are
answerable directly instead of by reading components and inferring.

Two sources of coverage:

- **Scenarios** (`src/harness/scenarios/`) — states that are slow to reach for
  real: empty account, fresh machine, 24 projects, failed deploy, expired
  token, merge conflicts. Each says what to check.
- **Palette sweep** (`--commands`) — every command in the Cmd+K registry, one
  page load each. Because every feature must register there (see "New feature →
  contribute commands"), new features get coverage automatically.

**The rule:** a Tauri command with no fixture is never given a plausible
default — it is recorded, badged, and fails the run. A screenshot from a
scenario with unmocked commands is *incomplete* and is not evidence. Add the
fixture, copying the shape from the `invoke<...>` type at the real call site
including its casing.

It cannot tell you anything about Rust, and it runs in Chrome rather than
WKWebView. Full guide: [docs/ui-harness.md](../../docs/ui-harness.md).

**Several harnesses at once** (other worktrees, other agents): never assume
1425 is yours. Give each its own port *and* its own `TMPDIR` (the capture
script's Chrome profile lives there), the same in both shells:

```bash
export SHIPSTUDIO_HARNESS_PORT=1437 TMPDIR=$(mktemp -d)
pnpm harness &
node scripts/harness-capture.mjs <scenario>
```

## Phone screens without a simulator

`cd mobile && pnpm qa:web` renders the companion app with react-native-web
against the mock Mac and captures a fixed list of phone screens, light and dark,
at 402×874 @3x into `mobile/qa-shots/` with a `report.md` (console errors and
text cut off, per shot). It pairs through the real confirm screen and reaches
offline, "This isn't your Mac" and the bar fold by restarting the mock. Ports:
`--web-port 8098 --mock-port 47498 --cdp-port 9681`; `--only <prefix>`,
`--themes dark`, `--out <dir>`. The web stand-ins for native modules are swapped
in on the web platform only. Tab-bar position, safe areas, Material icons and
grey images are web artifacts: see docs/mobile.md, "Phone screens without a
simulator", for the full list.

## Frontend Tests (Vitest + React Testing Library)
```bash
pnpm test:run     # Run all tests once
pnpm test         # Watch mode
pnpm test:ui      # Run with Vitest UI
```

Tests are in `src/**/*.test.{ts,tsx}`. Uses official `@tauri-apps/api/mocks` for mocking Tauri IPC.

## Backend Tests (Rust)
```bash
cd src-tauri && cargo test
```

**In a worktree** (`.claude/worktrees/<name>`), build against the shared target dir so each
worktree doesn't compile the crate from scratch: set `CARGO_TARGET_DIR` to the main checkout's
`.claude/cargo-shared` (absolute path) for every cargo and `pnpm tauri` command.

Unit tests are colocated in source files using `#[cfg(test)]` modules.

## Onboarding / Setup Testing

Onboarding is critical — it's the first thing every new user sees, and it ends in a conversation with the Chief of Staff.

**What it asks for, in three parts:** (1) one engine Agents can run on (Claude Code, Codex or OpenCode), installed and signed in, the only required part; (2) your agents from another assistant, over Remote Access; (3) your phone, paired by scanning a code. People look at one thing and make one decision at a time, so every screen is one question and one action. `OnboardingRouter` → `AgentOnboardingScreen` (`src/components/setup/agent-led/`):

One straight line of one-question screens (`lib/onboardingFlow.ts`, `components/setup/flow/`): a progress bar, Back, one big button, one sentence each. The step is saved (`shipstudio.onboarding.flow`), and a launch with an unfinished onboarding reopens it (`postSetupViewFor`).

1. **Welcome** — one line on what this is.
2. **Engine** — Claude Code, Codex or OpenCode (only engines `agents::engine` can run are offered), then each install / sign-in its own screen (Codex first gets the package manager and Node.js); each starts on its own and ticks from the app's checks. Each runs like a native installer, never a raw terminal (`flow/InstallProgress.tsx`, `lib/installProgress.ts`, patterns tested against real installer output in `lib/__fixtures__/install/`): plain steps moved on by the real process's output, the Mac password or a browser code in fields of their own, the terminal folded under "Show details", and a failure said as its one cause and fix. Its Continue goes on to the optional parts.
3. **Your agents** (`flow/AgentsFlow.tsx`) — "Bring your agents from another assistant?" is answered by picking it: Claude, ChatGPT, Grok, Another assistant, or "I'm starting fresh" (same weight, the way past). A pick walks Remote Access a screen per step, each ticked from `get_remote_access_status` and passed over when already true (`firstAgentsStep`): Tailscale on this Mac → Turn on remote access, one click: when Tailscale wants its one-time approval (HTTPS certificates and the `funnel` node attribute, one page) that same click opens Tailscale's page, the app keeps the waiting CLI alive (`remote_access::start_approval_watch`, `tailscale::PendingApproval`) and finishes the Funnel the moment the user approves, and the screen goes on by itself; a CLI error with no link (HTTPS off, no `funnel` attribute) deep-links the admin page with Try again beside it → add the link to *that* assistant (its own steps from `assistantGuides`, a button to its connector settings only where the vendor documents the URL, a big Copy the link; Done only on `everConnected` from that assistant, `assistantConnected`) → send it the message (the import is allowed on arrival, since the pick was the yes; Done when the assistant has asked to start). The interview itself carries on in the Chief's chat, whose first card is its "OK to start?".
4. **Your phone** (`components/phone/PhoneFlow.tsx`) — "Use your agents from your phone?" Set up my phone walks: get the app (App Store / TestFlight / the invite, per `lib/phoneApp`; "I have it" is the person's word, never a tick; "Build it on this Mac…" only in a dev build, `COMPANION_INSTALL_ENABLED`) → Tailscale on this Mac (Done from its status) → Tailscale on your phone with the Mac's account named and Tailscale's App Store link (Google Play only once `links.playStore` exists) (Done when `companion_tailnet_phones` sees one switched on, else "I did it") → turn on phone access (Done when ready) → the code, big and alone, titled with the phone's own words → Allow (neutral `strong`) when the request arrives → Paired → the Chief's greeting (`CHIEF_GREETING`, written by `agents::ensure_main`; no model turn runs until the user replies).

Every screen of an optional part has **Skip for now** (the agents question has "I'm starting fresh", the phone's **Not now**), going on to the next part. A check that is simply the user's move (Tailscale not installed yet, Tailscale's approval, an assistant not connected yet) says **Waiting for you**, neutral with a hollow mark; amber **Not done yet** is only for something that went wrong. The words both sides say (the desk's "Pair your phone" button and where it is, the phone's "Scan the code" and "Pair", Allow, each step's title) are one string each in `packages/companion-protocol/src/pairWords.ts`. Checks that pass while you're on the screen move on by themselves (`useAdvanceWhenPassed`); arriving on one already done moves on too once its status loads. Each screen arrives with the same short rise, the bar fills within a part, Done pops in, and Paired is a moment (a ringed tick that springs in), all tokens (`--motion-*`), reduced for `prefers-reduced-motion`. The Phone panel runs the same `PhoneFlow` screens in its own small frame (`PanelStepShell`) while no phone is paired, its step saved (`shipstudio.phone.flow`).

Copy names every prompt before it appears: Tailscale's VPN configuration (on the Mac and on the phone), the camera on the phone's code step, the browser on a sign-in.

The phone's half (`mobile/src/app/pair.tsx`, `mobile/src/lib/pairSteps.ts`) is the same, one screen each with Back and a bar, its step saved: "Start at your computer" (the Mac is set up first and nothing on the phone works until then; "My Mac is set up", or "I don't have it on my Mac yet" → the download address, "Send the link to my Mac") → Tailscale on this phone, saying what it is and to sign in with the Mac's account (Done when the phone sees it installed) → "On your Mac, click “Pair your phone” at the bottom of the sidebar" (Scan the code, the Mac's own words) → the camera → "Pair with <Mac>?" → "Click Allow on your Mac" (waits) → Paired. A phone that has paired before opens on the Mac's button. "Try the demo" is a quiet link on the first screen only.

Two clicks from launch past the engine (Get started, an engine card) when nothing needs installing, then "I'm starting fresh" and Not now to the Chief. A skipped part comes back later as one card, each skippable (`lib/onboardingFlow.ts` lists them): bringing agents is the card under the Chief's greeting (`ImportChoiceCard`; the answer is the Mac's, `agents::import_choice`, so the phone stops asking too); the phone is a card in the Chief's chat once the first thing asked for is back (`ChiefPhoneOffer`, which opens the Phone panel) and "Pair your phone" at the sidebar's foot; another account is offered on the usage-limit line the moment one runs out; independence keeps its default (asks before anything risky), the Chief offers a change when the user sounds fed up (`agents/level_hint.rs`), and Settings → Independence has the slider. A launch saved on one of the screens older builds had (accounts, independence, phone, ready, import) counts as finished.

Keyboard: whenever nothing has focus, the screen's big button (or the recommended engine card) takes it, so Enter always goes on (`FLOW_FOCUS_TARGET`).

Every check says **Done** when it passes (and moves on by itself if it passed on that screen) or **Not done yet** with the one fix; a window closed before it finished (a cancelled install or sign-in) says so too. Never a silent screen.

The app verifies; nothing self-certifies: an engine counts when `get_full_setup_status` says it is installed and signed in. Backend `allReady` means exactly that (`has_agents_engine` in `commands/setup/status.rs`), and the background check after launch only logs — it never sends a user back to onboarding.

**Project tools are asked for in context.** Only Node and Git (plus Homebrew/winget to install them) are *required*, and only when work becomes a project. The GitHub CLI and sign-in are offered alongside as optional, with "Continue without" (remembered). Creating or importing one goes through `useGatedProjectStarts` (`src/lib/projectTools.ts`); a passing check is cached for the session, and the clicked button shows a spinner while the first one runs. If anything is missing, the Project tools dialog (`ProjectToolsModal`) lists it in plain words and runs the guided phase: the user's own agent installs the tools in a terminal (`buildGuidedSetupPrompt`) while the checklist ticks green from the app's own checks, then the project flow carries on. The same rule holds in Rust: the agent and Remote Access `create_project` tools check Node/Git first (`missing_project_tools`), answer the Chief with "ask the user to set up project tools", and emit `project-tools-needed`, which opens the dialog. Hosting stays in a project's Push popover.

Someone whose only agent CLI is one Agents can't run (Cursor, "Other") counts as set up (`brought_own_agent`), rather than being looped through onboarding: `postSetupViewFor` lands them on their projects, and Agents shows a "no engine" panel.

The classic step-by-step wizard and its "Try classic onboarding" toggle were removed: it gated the app on developer tools onboarding no longer asks for.

### Looking at it

- `pnpm harness` scenarios: every screen and failure state is an `onboarding-*` scenario (`src/harness/scenarios/onboardingFlow.ts`; the optional parts' screens are no longer reachable from first run and have no scenarios; the Phone panel's are `phone-*`, and the phone's own are `pair-*` in `cd mobile && pnpm qa:web`; `onboarding-fresh` is the welcome, `onboarding-engine-connected` the last screen, `onboarding-end-to-agents` the engine → Agents, `onboarding-status-failed` a check that couldn't run; `onboarding-engine-install`/`-installing`/`-checking`/`-details`/`-signin` and `onboarding-codex-prereqs` (the password field) the running states, `onboarding-install-*` and `onboarding-signin-failed` each failure), `agents-first-run-import-choice` and `agents-first-result-phone-offer` (the questions that left onboarding), `launch-returning` (launch lands on Agents), `project-tools` and `project-tools-running`.
- `SHIPSTUDIO_FORCE_SETUP=fresh pnpm tauri dev` — mock backend; installs and sign-ins play a scripted run (steps, Homebrew's password prompt, a sign-in link) and then flip mock state, with `SHIPSTUDIO_FORCE_INSTALL_FAILURE=network|disk|permission|admin|homebrew|signin` failing each item's first run once; and the Project tools dialog plays the scripted `DemoAgentTerminal`. Nothing touches the host machine. Also `auth-only` (engines installed, none signed in). Note that `both-agents`, `codex-only` and `almost-done` have a ready engine, so mock `allReady` is true and launch **skips onboarding entirely** (straight to Agents); use them to look at the post-setup app, not the hand-off.
- `SHIPSTUDIO_FORCE_ONBOARDING=1 pnpm tauri dev` — real checks, onboarding forced open, the pick phase always shown even on a set-up machine; `mark_setup_complete` is in-memory only.

### Testing on a Fresh Machine (Real End-to-End)

The gold standard: no env vars, a machine with nothing installed. `scripts/onboarding-vm.sh` wraps it with [Tart](https://github.com/cirruslabs/tart) (setup in the script header; use the `macos-sequoia-vanilla` image — *base* ships with Homebrew and ruins the test):

```bash
./scripts/onboarding-vm.sh fresh   # build DMG if needed, boot a pristine VM with it mounted
./scripts/onboarding-vm.sh reset   # throw the used VM away; next fresh starts clean
```

VM login is admin/admin; the DMG appears under "My Shared Files → dmg". Locally-built DMGs aren't notarized — right-click → Open.

**Checklist:**

- [ ] Claude Code card: installs via terminal, sign-in completes, hand-off screen names it
- [ ] Codex card on a bare machine: package manager and Node.js install first, then Codex, then sign-in
- [ ] Signed in, Continue asks "Bring your agents from another assistant?" (pick one, or I'm starting fresh) then "Use your agents from your phone?"; starting fresh and Not now land on Agents with the Chief's greeting, starters and the one import card; the Chief runs on the engine chosen
- [ ] Bring my agents: each Remote Access screen ticks Done by itself (Tailscale, the link reachable, the assistant connected); the import's OK card waits in the Chief's chat
- [ ] Set up my phone from a TestFlight install: every screen one question; the QR scans; Allow on the desk; both sides say Paired
- [ ] After the first reply to something you asked, the phone card appears once; Set up my phone pairs (each phone step ticks Done by itself; HTTPS certificates off says Not done yet with the admin page)
- [ ] Quit mid-way (e.g. on the sign-in) and relaunch: it reopens on that screen
- [ ] Re-launch lands on Agents, not onboarding (setup_complete persisted)
- [ ] New project: the Project tools dialog lists what's missing, the agent installs it, the checklist turns green, the new-project flow opens
- [ ] A project window (opened from a project) still goes straight to the workspace

Key files: `src/components/setup/agent-led/AgentOnboardingScreen.tsx`, `src/components/setup/ProjectToolsModal.tsx`, `src/lib/agentOnboarding.ts`, `src/lib/projectTools.ts`, `src-tauri/src/commands/setup/` (checks, mock/force modes).
