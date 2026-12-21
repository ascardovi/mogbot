# Usage wallets (`agents/wallet.rs`)

Answers: **when one subscription runs out, can the agents keep going on
another?** Each engine has an ordered list of accounts (Settings → Accounts &
usage; the account row at the foot of the Agents sidebar; ⌘K "Switch
account…", "Add an account…"). One of them is always
**this Mac's own sign-in**: the `claude` / `codex` login already on the
machine (`id: "default"`), which every turn used before wallets and still
uses while it is the only one. It can be renamed and moved down, not
removed. Until the user names it, it is shown as who it is signed in as
(the email below), else "Signed in on this Mac", and in a sentence "this
Mac's own sign-in" (`wallet::shown_name`, `line_name`); "This Mac" read as
a place, not an account, so it is never shown as a name.

**Usage at a glance, always in sight** (`AccountSwitcher`; words shared
with the phone in `companion-protocol/src/usageGlance.ts`): the row at the
sidebar's foot says the total across every account ("72% left · 2
accounts"), draws ONE ordinary bar filled to that figure (never a segment
per account: the owner read two accounts at 50% drawn as two half-full
segments as "two 25s"; nothing read, an empty dashed track) and the next
refill ("Refills in 2d 4h · 1 account not read" when one is left out). It
never asks for a reading itself (`agents_usage_overview` with `look: false`).
The bar's fill and the headline say the same thing, everywhere: what is
**left**.

**The total** (`usageGlance` `total`, `totalOf`; the owner's words: "an
account with 100% left and an account with 44% left … so you can see overall
that I have most of my limit left"). Each real account adds its weekly
limit's left (its tighter limit's when the engine reported no week) and
counts equally: plans' sizes aren't reported, so none is weighted or
guessed, and the words say "across 2 accounts" (or "across 2 Max accounts"
when every one counted is on that plan). A second sign-in of an account
already counted and an account with no reading add nothing ("1 account not
read yet, not counted"; short, "1 account not read", `total.notRead`); an
account out of usage adds 0. Two at 50% are 50%; one at 0% and one at 100%
are 50%. How it is weighted is said under the hero (`total.weighting`,
`weightingOf`): "Both on Max, so each counts the same.", or, with plans that
differ or aren't known, that it is a plain average because plan sizes
aren't reported. The bar is amber only when the total is at or under 10%
(`total.tone`). Desk and phone compute it in the same function.

**The Usage view** (`AgentsUsageView`, `USAGE_ID`; opened by that row, ⌘K
"Usage and accounts…", "Switch account…", "Add an account…"). Two levels.
*The overview*: the total as a hero ("72% left across 2 Max accounts",
"Next refill in 2d 4h · sam@example.com, Thu 3:15 AM", the one bar and how
it is weighted; the rows below name the accounts, so the bar doesn't); a calm bar when every
account is nearly out (add an account, carry on with the other engine when
it has room, or "Wait until …"); "Accounts", one row each in the order work
tries them (`AccountRow`: keycap, name, a small bar, what it adds, In use /
Next / "Out of usage", refill countdown; a signed-out row has its own Sign in
beside it, the same sign-in as its page; under each, who uses it,
`usersLine`: "Only Riley runs here · also used by Finance this week", and,
with two or more accounts of its engine, a ticked **"New work starts here"**
on the one in use and **"Use for new work"** on the others), with "Add an
account" at the heading's right. Then **Runs on** (`runsOnRows`): each agent
whose engine has two or more accounts, with the account it runs on in a menu
(Any account, or one only; `agents_update` with `account`, the same choice
as its Model menu), so moving work from one plan to another is on this
page. With one account the hero has no eyebrow. The hero's words
(`totalWords`) are the phone's hero's and the chat header popover's too, so
those three never word the total or its refill differently; then the crossover choice and other compute.
The user's word for the moment a limit comes back is **refill**, everywhere
(hero, chips, lines, the phone); "reset"
stays only in code and in what agents are told. *An account's page*
(`AccountDetail`; "Usage › Work" with a back arrow, Esc or ⌘[ to return;
`requestUsageAccount` opens one from elsewhere, as the chat header's account
chip does): its keycap, name, state pill, place in the order, plan and who,
"Use for new work" and a menu (Rename, Move up / Move down, Sign in again,
Remove); its notices (the one fix for a sign-in problem, "Same Claude
account as …", this Mac's sign-in having changed); and "Limits": the limit
cards (5-hour, weekly, per-model, each with its countdown chip, pace marker,
the Mac's labelled run-out estimate and the pace in words). Adding is one click
per engine (a free name, then its sign-in). Onboarding offers adding right
after the engine's sign-in ("Add another account?", skippable). The phone
has the same two levels: the Usage sheet (the total, then a row per
account) and an account's screen (`mobile/src/app/usage-account.tsx`);
Settings → Accounts & usage leads with the same total
(`mobile/src/components/usageStack.tsx`).

**One account signed in twice** (`inventory::same_as`). A Claude account
added here signs in with `claude auth login` in the user's browser, which
signs in as whoever claude.ai is already signed in as, so "adding" an account
can add the same one again; the email shown for it was typed by the user,
not read. Observed on the owner's Mac (2026-11-09): This Mac's sign-in and
"Personal Account" read 23% of the same weekly window resetting the same
second, and moved in lockstep for days though no turn ran on Personal: one
account counted twice. So an account's identity is compared, never its
figures: Claude Code's `.claude.json` `oauthAccount.organizationUuid`
(`identity.rs`), else the `anthropic-organization-id` header its one-token
read answered with (`usage_read::ORG_HEADER`, kept per account in
`usage-readings.json` `orgs`, forgotten on a new sign-in); Codex's
`chatgpt_account_id` and user. A later account with the same organization
on a plan that isn't shared by seats (not Team, Enterprise, Business, Edu)
is `sameAs` the first: it counts once in totals (`compute::totals`), draws
no segment of the meter (the glance's `meterKeys`; one line under the meter
instead, `sameNotes`), and its key says plainly "Same Claude account as … —
adds no extra room" with "Sign in with a different account" and "Remove"
(words in `companion-protocol/sameAccount.ts`, shared with the phone). The
header is in Claude Code's own code but was not yet observed on a setup
token's answer here; without it nothing is marked. When one sign-in of an
account is marked out, every other sign-in of it is too
(`wallet::mark_out_with_twins`), so failover never switches to the same
account under another name.

Adding guards the trap: before the sign-in opens the browser, the dialog
says the browser signs in as whoever is logged into claude.ai (or
chatgpt.com) and to sign out or use a private window; the moment it returns,
`agents_usage_check_account` reads that account once (`usage_read::check_one`)
and, when it is one already here, the dialog says so at once with "Try again
with a different account" or "Remove it".

**This Mac's sign-in became another account** (`agents/sign_in_change.rs`).
Signing Claude Code in on this Mac as someone else swaps the account behind
This Mac silently: on the owner's Mac (2026-11-09) it went from an account
resetting Mondays 4 PM to the one "Personal Account" already was (Saturdays
10 AM), so both entries became one account and the other was no longer
connected. Each inventory read keeps the identity of This Mac's sign-in per
engine (`usage-readings.json` `signIns`: the organization, else the email,
with first/last seen and a weekly reset observed while it was signed in; a
reading older than the identity is never credited to it). When it changes
and the previous account isn't connected (no other account has its identity,
or its weekly reset when its identity is unknown), Usage says once: "This
Mac's Claude Code is now signed in as X. Your previous account (Y, resets
Mondays 4 PM) isn't connected anymore — add it to keep stacking", with "Add
it" (the add flow) and "Not now" (`agents_usage_sign_in_seen`). Before any
history existed, the one record that tells accounts apart is This Mac's own
weekly-reset samples: a reset that moved to another time of the week and
stayed there is said as exactly that, naming nobody (`byReset`).

**The sidebar row** says, in words anyone reads, what the agents can still
do and when it refills (`usageGlance` `row`): the total ("72% left", or
"57% left this week" with one account), "2 accounts" only when there are,
the total bar and "Refills in 2d 4h". Its corner dot shows only when the
user must act or agents are out; the phone's Agents list says the same.

**Removed (17 Dec 2026): usage modes, forecasts, "Where it went" and "Ideas
for leftover usage".** Agents just run, and switch accounts when one runs
out. The tools `forecast_usage`, `set_usage_mode`, `add_spare_work`,
`finish_spare_work` and `run_routine_now` answer in one line
(`mcp::retired`); the phone's `agents.usage.setMode`, `agents.spare.add` and
`agents.spare.spendNow` are refused with "no longer available"; the
inventory still carries `mode` (always `normal`), `spare`, `backlog`,
`spent` and `changes` (always empty) and the per-turn and per-run estimates
(never sent) for older phones. The old mode, list and "spend first" entries
stay on disk, unread.

**"Use for new work"** (`agents_account_use` → `wallet::use_first`; the
phone's `agents.accounts.use`, audited) puts the account first in its
engine's order: every turn that *starts* from then on tries it first; a
turn already running finishes on the account it started on; it is refused
for an account that isn't signed in. Nothing else moves, and failover
carries on down the order as before. The conversation follows by the same
`carry_session` as any switch, and Chrome/MCP reach by `account_reach`.

**Runs on, per agent** (`Agent.account`, the … menu's "Runs on"; the
phone's agent controls): Any account (the default) or one account. Set to
one, its turns run only there (`wallet::for_agent`), never failing over to
another: when that one is out, the turn ends on the engine's usage-limit
line plus one Note saying how to let it use any account
(`runner::pinned_out_line`). Already marked out until a reset the engine
reported, it ends that way before the turn runs, without spending a
refused try (`wallet::pinned_and_out`); out with no reset known, it is
tried. Moving engine clears it; removing the account
clears it with a Note. The chat header's chip names the account its last
turn ran on (`AgentView.ranOn`, only while its engine has 2+ accounts),
"· only" when set there. Every row, This Mac included,
says who it is signed in as and its plan only as the engine's own files
record them (`agents/identity.rs`: Claude Code's `.claude.json`
`oauthAccount.emailAddress` / `planDisplayName`; Codex's `auth.json`
`id_token` `email` / `chatgpt_plan_type`), re-read on every listing and when
the window regains focus; nothing there, nothing shown. Each added account is signed in into a folder of its own,
reusing the isolation `commands/accounts.rs` already had for workspaces (an
added account's id is a fresh one, never a workspace's):

| | Claude Code | Codex |
|---|---|---|
| Folder | `CLAUDE_CONFIG_DIR=~/.<slug>/accounts/<id>/claude` | `CODEX_HOME=~/.<slug>/accounts/<id>/codex` |
| Sign-in | `claude auth login` (the first sign-in's own command) under that `CLAUDE_CONFIG_DIR` in a backend PTY (`workspace_connect_start`, service `claude`), with `CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_SECURESTORAGE_CONFIG_DIR` removed; done when it exits 0 **and** `claude auth status` as that folder says `loggedIn` (`accounts::finish_claude_folder_sign_in`) | `codex login` under that `CODEX_HOME` (`workspace_connect_start`), done when it exits 0 |
| Signed in means | that confirmed sign-in, recorded as `.signed-in-here` in the folder (`accounts::claude_folder_signed_in`); or, for an account an older build added, its stored token while unexpired | its `auth.json` exists |

**Claude Code keeps the login, never this app.** Anthropic doesn't allow
third-party apps to store Claude session tokens, so an added Claude account
is a Claude Code config folder and nothing more. Claude Code 2.1.318 on keys
its Keychain login per folder (read in 2.1.323's own code: the service is
`Claude Code-credentials` plus `-<first 8 hex of sha256(CLAUDE_CONFIG_DIR)>`
whenever `CLAUDE_CONFIG_DIR` is set and `CLAUDE_SECURESTORAGE_CONFIG_DIR`
isn't; both items were seen in this Mac's Keychain), so the folder alone
isolates the login and `HOME` is left alone. Below that version
(`claude --version`) the sign-in is refused with "Update Claude Code first",
because one shared item would sign this Mac's own Claude Code in as the new
account. A turn on the account gets `CLAUDE_CONFIG_DIR` and has
`CLAUDE_CODE_OAUTH_TOKEN` and `CLAUDE_SECURESTORAGE_CONFIG_DIR` removed
(`wallet::env_for`, `wallet::env_unset_for`); its MCP config, skills,
settings and deny rules come as for any account (the shared links below,
`account_reach::sync_servers`, the turn's own `--mcp-config` and
`--settings`). The same folder login now backs workspaces' Claude sign-in
(Projects → Agents panel).

**Accounts an older build added** (`claude setup-token`, its token kept in
this app's Keychain and passed as `CLAUDE_CODE_OAUTH_TOKEN`) keep working on
that token until they are signed in again; their page says "Sign in again to
keep this account working: it still uses a saved token." with **Sign in
again** (`AccountView.signInAgain`, `wallet::needs_sign_in_again`). Once the
new sign-in is confirmed, the stored token, its expiry and the typed email
are deleted (`accounts::clear_claude_token`) and turns stop passing any
token. Nothing captures a token any more: `claude_connect_start` and its
scraper are gone.

Nothing else of the account isolation comes along: no `GH_CONFIG_DIR`, no
workspace credentials, so an agent's `gh` and git identity are the user's
own on every account. The folder gets symlinks to This Mac's
`settings.json`, `CLAUDE.md`, `agents`, `commands`, `skills`, `plugins`
(Claude Code) or `config.toml`, `AGENTS.md`, `prompts`, `skills`,
`models_cache.json` (Codex), where it has none of its own, so an agent
behaves the same on every account. **Not** shared: logins and history.
Claude Code's `.claude.json` (the signed-in account *and* the user-scope
MCP servers) stays per account, but its servers are brought over (below).

**The same reach on every account** (`agents/account_reach.rs`; Claude
Code 2.1.319, read in its own code and observed on this Mac 2026-11-08):

- **MCP servers.** Before each turn on an added account, This Mac's
  user-scope `mcpServers`, and each project's (`projects["<path>"].mcpServers`,
  such as the preview server registered for one project), are merged into
  the account's `.claude.json` (`sync_servers`): only those keys, atomic 0600 write, the account's own
  servers kept, a server This Mac dropped removed only if the sync put it
  there (`.synced-mcp-servers.json` beside it). Nothing else of the file is
  touched; no login is copied. The servers' OAuth tokens live in Claude
  Code's secure storage, which is per config dir (Keychain `Claude
  Code-credentials-<sha256(dir)[..8]>`, key `mcpOAuth`), so a server that
  signs in by OAuth (Figma, Webflow…) needs **one sign-in per account**. On
  a switch to an added account the app runs `claude mcp list` as that
  account in the background and says once, in a quiet Note, which need it:
  "On Personal, Figma and Webflow need a one-time sign-in for Riley … In a
  terminal on that account, run claude, type /mcp and sign in." Servers with a static
  header or URL key work at once (their definition carries it; the file is
  0600 like This Mac's).
- **Claude in Chrome.** `--chrome` reaches the extension through the
  claude.ai bridge *as the claude.ai account of the OAuth token in use*
  (`bridgeConfig.getUserId`), and the extension in the user's Chrome is
  signed in to This Mac's. So on an added account `--chrome` finds no
  browser (observed: `claude --claude-in-chrome-mcp` under the account's
  `CLAUDE_CONFIG_DIR` answers "Browser extension is not connected"; under
  This Mac's it lists the browser). A turn on an added account therefore
  runs `--no-chrome` and gets the same server through `--mcp-config`,
  started by `/usr/bin/env -u CLAUDE_CONFIG_DIR -u CLAUDE_CODE_OAUTH_TOKEN
  -u CLAUDE_SECURESTORAGE_CONFIG_DIR claude --claude-in-chrome-mcp`, so it
  signs in to the bridge as This Mac and reaches the user's own Chrome.
  Claude Code drops a config entry named `claude-in-chrome`, so it is
  `user-chrome` (`account_reach::CHROME_SERVER`); `e2e_alias` maps
  `mcp__user-chrome__*` back to `mcp__claude-in-chrome__*` in the broker and
  the stream, so the browser gate, cards, "What it did" and capabilities
  treat it exactly as the real one, and the turn's prompt names the tools.
  Observed: a `--print` turn under another `CLAUDE_CONFIG_DIR` loaded
  `user-chrome` (20 tools) and `list_connected_browsers` returned the user's
  browser. Nothing for the owner to do.
- **claude.ai connectors** belong to each claude.ai account and can't be
  copied. When a switched turn's engine lists what it has, `lost_line`
  compares it with the last turn's and posts one Note. What the account
  lists as needing a sign-in is said as that ("On Personal, Figma needs a
  one-time sign-in…"), never as a claude.ai connector; the rest: "Gmail isn't
  reachable on Personal. If it's a claude.ai connector, turn it on at
  claude.ai/settings/connectors while signed in as Personal; agents use them
  in your Chrome meanwhile." (or "or connect them here" without the browser).
  The capabilities list can't tell a claude.ai connector from another
  server, so the line doesn't claim which it is. The access chain already falls
  back to a connection here or the user's Chrome for that service, since
  the connector is no longer in the agent's capabilities.
- **Not verified:** a real `claude auth login` into an added account's
  folder and a full turn on it (the sign-in needs the owner's browser),
  whether such a folder sign-in reaches claude.ai connectors (This Mac's
  does) and Claude in Chrome directly, and whether a legacy `setup-token`
  token reaches connectors at all (its scope may be inference only; then
  every connector is "not on" for that account and the Note says so, which
  is honest either way).

**Failover** (`runner::run_on_accounts`, around `run_turn`):

1. A turn runs on the first account, in order, that is signed in and not out
   (`wallet::choose`). With one usable account there is nothing to choose:
   it runs, and the engine says whether it can, exactly as before wallets.
2. A turn that fails as the usage limit (`failure::describe_now` →
   `FailureKind::UsageLimit`) marks its account out until the reset: the one
   in the failure (from the message, or the engine's own
   `rate_limit_event` / rate-limit snapshot read during the turn,
   `failure::with_reported_reset`). A `rate_limit_event` whose window is
   `rejected` marks it too, mid-turn (`wallet::reported_out`). No reset
   reported: out for an hour (`UNKNOWN_OUT_MS`), then tried again; one failed
   try is one quick refusal and re-marks it.
3. The turn runs again on the next account, with the same request and one
   bracketed line telling the model the last attempt stopped at a usage limit
   and to carry on rather than start over (`continue_prompt`). At most
   `MAX_SWITCHES` (4) per turn, and an account is never tried twice in one.
4. The chat gets a quiet Note whenever a turn runs on another account than
   the agent's last one: "Switched to Work: This Mac is out of usage until
   10:00 AM." (only the reset the engine reported is named; "is out of usage"
   without one). The phone shows the same Note as a Line.
5. Nothing left (two or more signed-in accounts, all out): the turn ends on
   one error line, tagged as the usage limit with the earliest reported reset
   so the usual "Retry at …" is offered: "Both Claude Code accounts have
   reached their usage limit. The first is back tomorrow at 10:00 AM." Never
   silent, and never refused while a lone account could still try.
6. Routines, check-ins and delegated turns go through the same path. Take
   over drives the session on the account the agent's turns last ran on.
7. **A login that expired** (18 Dec 2026). Claude Code says so as an
   assistant message of its own (model `<synthetic>`, top level), beginning
   "Failed to authenticate: this login reached its time limit and cannot be
   renewed" (`stream::expired_login`: that exact opening, on a synthetic
   message only, so the model quoting it, a tool's 401 or a sub-agent's
   message is never read as one). It is kept out of the chat like the
   engine's API errors. When that is all the try did (its `result` came as an
   error, no tool ran on any try, nothing was said, not the app's own tidy;
   `turn::login_retry_safe`, `accounts::expired_login_moves_on`), the same
   request runs on the next signed-in account of the same engine, each tried
   once under the same `MAX_SWITCHES`, after a Note naming the login that
   expired; the next account says "Switched to …" as usual. Never for an
   agent set to one account, never a pick-up, never the other engine (this
   is not the usage limit, so `crossover` isn't asked), and the account is
   not marked out of usage. An added account's refusal is remembered in
   memory against its sign-in marker's time (`wallet::rejected_login`): it
   reads as not signed in, and isn't started again, until it is signed in
   again here (which rewrites the marker) or the app restarts. Nothing on
   disk, the token or the order changes. With no account to move to, or
   after work began, the turn ends signed out, and when the try ran on an
   added account the line names it ("Claude Code is signed out on Work.",
   `failure.account`, set only by the try that failed) and its button opens
   Accounts & usage instead of this Mac's own sign-in. Not verified against
   a live expired login here: the wording is from the 18 Dec incident, and
   this Mac's own login expiring is not remembered between turns (it has no
   marker), so each turn would try it once and say so.

**The conversation carries over.** Verified in Claude Code 2.1.318's own
code: transcripts live at `$CLAUDE_CONFIG_DIR/projects/<cwd with every
non-alphanumeric character as "-">/<session>.jsonl` (with a `<session>/`
folder beside it for sub-agents and saved tool output), and the Agent SDK's
own resume helper resumes a session by writing its transcript into another
config dir, so a copied transcript is the supported mechanism. Codex 0.166:
`$CODEX_HOME/sessions/YYYY/MM/DD/rollout-…-<thread>.jsonl`, found by id in
its sqlite state first and by a filename scan when that misses (source,
`rollout/src/list.rs`). So before a turn resumes on an account,
`wallet::carry_session` copies the **newest** copy of the transcript among
the engine's account folders into this one at the same relative path (mtime
kept, so A → B → A carries B's newer copy back). If the engine still can't
find it ("No conversation found", "no rollout found"), the existing fallback
starts a new session with the recent visible conversation (`with_recap`),
**except** on a switch after a try that already ran a tool: a new session
would see only the chat, not what its tools did, and could do it all again
(send a message twice, redo writes). That turn stops on a plain line instead
(`runner::not_carried_line`). Carried copies are written 0600.

**A recap never repeats what is on its way.** The user's message is queued
under its chat message's id (`runner::enqueue_user`), and a recap leaves out
the messages the turn answers and those queued behind it
(`runner::on_the_way`): a message sent while a turn ran was in the log *and*
on the queue, so a new session read it in the recap and then again as the new
message ("your message came through twice"). The queue also refuses the same
id twice.
Claude Code itself handles thinking written under another organization: it
says so and regenerates it (string in its binary), rather than failing.

**What is observed vs assumed** (research 2026-11-05, Claude Code 2.1.318,
Codex 0.166; sources: the installed binaries, openai/codex `main`,
anthropics/claude-code#103820, #103253, #70697):

- Claude Code's limit (observed in 2.1.304 output, #103820): a
  `rate_limit_event` with `status: "rejected"`, `resetsAt` (epoch s) and
  `rateLimitType`, then an assistant message and a `result` with
  `api_error: "usage_limit_reached"` and the text "You've hit your weekly
  limit · resets 11am (UTC)" (labels: 5-hour, weekly, Opus, Sonnet, Fable,
  usage credit), exit 1. `resetsAt` is the machine-readable reset; the text's
  time is display only. The old "Claude AI usage limit reached|<epoch>" is
  gone from 2.1.318 (still parsed). A server-side 429 throttle says "not your
  usage limit" and is not a switch. **Known gap:** #103820 reports long
  sessions exiting 1 with none of those events on stdout (only in the
  transcript); such a turn reads as an unfinished turn, not a limit, and
  doesn't fail over.
- Codex's limit (source): HTTP 429 `usage_limit_reached` with `resets_at`;
  `codex exec --json` carries only text ("You’ve hit your usage limit … try
  again at 3:15 PM.", with U+2019), app-server's `turn.error` carries
  `codexErrorInfo: "usageLimitExceeded"`; the reset is read from
  `account/rateLimits` when the text has none. Matched by text in both.
- Keychain: Claude Code 2.1.318 keys its own login per config dir
  (`Claude Code-credentials-<sha256 prefix>`); older builds shared one
  (#70697). Added accounts now rely on the per-folder item (2.1.318 and
  later, enforced at sign-in); the setup-token path remains only for
  accounts added before, until they sign in again.
- **Not verified:** a real failover against a live exhausted account (no
  exhausted account was available), resuming a copied transcript on a second
  real account of either engine, and Codex's keyring-backed auth
  (`cli_auth_credentials_store = "keyring"`), where `CODEX_HOME` isolation
  depends on how the "Codex Auth" item is keyed. Unit tests cover detection
  (real wordings), choosing, marking, the lines and the transcript copy.
- Falling back across engines: see "Carrying on with the other engine" below.

The plan reading (`quota.json`) is one account's picture: when a turn on
another account reports one, the old reading is cleared first
(`wallet::reading_moves_to`), so Codex's sparse updates never merge two
accounts' windows. The wallet itself is `<agents root>/wallet.json`: the
ordered accounts with their last limit, which account each agent last ran on,
and which account each engine's reading came from. Removing an account
first carries every conversation in its folder that is newer there into this
Mac's own (`wallet::keep_sessions`), so an agent that last ran on it resumes
where it was, then deletes its Keychain items and its folder (`accounts::forget_isolated_account`,
which refuses any id a workspace uses). A turn (or a taken-over terminal)
holds the account it runs on (`wallet::hold`); removing one that is held
takes it out of the list at once, so no new turn starts there, and leaves its
folder and sign-in until the last turn on it ends ("Removing after Finance's
turn ends.", `wallet::Removed::After`), then carries its conversations over
and deletes them. A quit before then finishes it at the next launch
(`wallet.json`'s `removing`, `wallet::finish_pending_removals`). The phone reads the list read-only
(`agents.accounts`) in its Settings, once an engine has more than one.

## Carrying on with the other engine (`agents/crossover.rs`)

When every account an agent may use on its own engine is out of usage, its
turns can carry on with the other engine (Claude Code ↔ Codex) if that one is
installed and signed in with room. `runner::run_on_accounts` decides around
the wallet's own loop (`run_on_engine`):

- **The user's choice, per engine** (`crossover.json` beside the wallet;
  Settings → Accounts & usage, "When every Claude Code account is out"; the
  Chief's `set_engine_fallback`, behind a card): **Ask first** (default),
  **Carry on with Codex**, or **Wait for the refill**. Ask first puts one card
  in the agent's chat when a turn ends with every account out: "All your
  Claude Code accounts are out until 4:00 PM. Carry on with Codex until
  then?" — **Always** (Allow + always: sets Carry on), **Just this time**
  (Allow: this outage, until the engine has room again, at most a week),
  **Wait** (Deny). One card per engine at a time; it isn't swept by expiry and
  closes itself ("Claude Code has room again") when the outage ends. A yes
  runs the turn again on the other engine. The phone shows the same three
  answers and sends them the same way (`ApprovalCard`, the words from
  `companion-protocol` `crossover.ts`); Catch up opens the card rather than
  answering it; Settings → Accounts & usage there says "Claude Code out · on Codex
  until 4:00 PM" while agents are away. Older clients show Allow / Deny.
- **Never** for an agent set to one account ("Runs on"), never for the app's
  own tidy turn, never silently: the chat gets "Carried on with Codex (Claude
  Code is out until 4:00 PM)." plus, when relevant, what stays behind ("Claude
  in Chrome and the claude.ai connector Gmail stay with Claude Code; on Codex
  it uses your Chrome through the app's own extension, and your connections
  here").
- **Never twice.** A turn whose try already ran a tool before the accounts ran
  out (or a pick-up after a crash) isn't started again in a fresh session on
  the other engine: it stops on a line saying so, and the next message runs
  there. Asked in that case, the card's yes doesn't re-run it.
- **The conversation.** Engines can't open each other's sessions. The agent
  keeps `engine` and `session_id` as they were; `Agent.away` holds the other
  engine, its session there, since when and the reported reset. The first
  turn there starts a new session with the app's recap (`with_recap_as`,
  `crossover::carry_header`); later turns resume it. `run_turn` sees the
  agent as it is on that engine (`crossover::as_on`: no model, effort, pin
  or context reading of its own engine), and a confirmed session is saved to
  `away` (`save_session`). Recovery after a restart picks up the away session.
- **Back.** Once its own engine has room (an account not out, or its reset
  passed), the next turn goes home: one line, "Back on Claude Code: it has
  room again.", and its own session resumes with a recap of only what was
  said since it left (`back_header`). Start fresh while away starts fresh on
  both sides, without a recap.
- **Instructions and memory** are one file: the home's `CLAUDE.md` is Codex's
  project doc already; before and after each turn there, `AGENTS.md` in the
  home is made a link to it (`sync_instructions`). If Codex wrote an
  `AGENTS.md` of its own, the lines `CLAUDE.md` lacks are kept in memory
  under "### Saved on Codex" before it becomes the link. A bound agent's
  project's own `AGENTS.md` is never touched.
- **Shown:** the account row "Claude out · on Codex" (until when in its
  tooltip), Settings → Accounts & usage "Claude Code out · on Codex until
  4:00 PM", and the Chief's `usage_overview`.
- **Not verified:** a live turn on Codex carrying a Claude Code conversation
  (Codex isn't signed in on the development Mac), how a real Codex treats
  the `AGENTS.md` link when it writes memory, and take-over while away (it
  drives the agent's own engine's session, not the away one).
