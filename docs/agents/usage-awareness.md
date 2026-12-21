# Usage awareness (`agents/inventory.rs`, `agents/forecast.rs`, `agents/usage_plan.rs`)

Answers: **do the agents know what the user has, and use it the way they
want?** The agents (the Chief above all) can read what there is to run on.
They never slow down for limits.

**The capacity inventory** (`inventory::read`; the `usage_overview` tool,
`agents_usage_overview`, the phone's `agents.usagePlan`):

- Every engine (installed, signed in, how many agents run on it, the account
  its next turn runs on by `wallet::choose`, or that every account is out),
  and every account in the wallet.
- **Each account's own reading.** `quota.json` is one picture per engine;
  each account now also keeps its last reading in `usage-readings.json`
  (`usage_plan::archive`, from the same `Step::Quota` that records
  `quota.json`), so the inventory can say what *each* account last reported,
  with when. The engine-wide reading is given to an account only when the
  wallet recorded it came from that one (`wallet::reading_from`), or the
  engine has a single account; otherwise it is nobody's, and that account
  says "No reading yet". A signed-out failure forgets that account's own
  reading too. Windows past their reset drop, as in `quota::shown`. When
  both exist, the newer of the engine-wide and the account's own is shown
  (a check without a turn is often newer than the last turn).
- **Every account read without a turn** (`agents/usage_read.rs`): on open
  (20 s after launch), every 10 minutes while the app is open (20 on
  battery, see "Low power"), and when
  someone looks (the usage popover, Settings → Accounts & usage, the phone's
  `agents.usagePlan`, an agent's `usage_overview`, which waits up to 20 s for
  it) unless a check ran in the last 2 minutes; one at a time, never
  doubled. Each account's outcome is kept beside its reading
  (`usage_plan::Check`: `read`, `no_plan`, `cant_read` with why, `failed`)
  and served as `AccountLine.check`. A reading goes where a turn's goes
  (`usage_plan::archive`, with a pace sample), into `quota.json` too when
  it is that account's picture, and a used-up window marks the account out
  until its reset (`wallet::reported_out`). A refusal never clears a
  reading.
  - **Claude Code** (verified against a Max sign-in, 2.1.319):
    `GET https://api.anthropic.com/api/oauth/usage` with the sign-in's OAuth
    access token (`anthropic-beta: oauth-2025-04-20`), what Claude Code's
    own `/usage` reads. It answers each window (`five_hour`, `seven_day`,
    `seven_day_opus`, `seven_day_sonnet`, …) as `utilization` 0–100 and an
    RFC 3339 `resets_at`, `null` when it doesn't apply
    (`testdata/claude-oauth-usage.json` is a real answer, trimmed). The
    token is read where Claude Code keeps it: the login Keychain item
    `Claude Code-credentials` (suffixed `-<first 8 hex of sha256(config
    dir)>` when `CLAUDE_CONFIG_DIR` is set, as Claude Code names it) under
    the user's name, through `/usr/bin/security` on a pipe (Claude Code
    writes that item with it, so no prompt), else `<config
    dir>/.credentials.json`; for an added account, the sign-in its turns
    run on: the setup token an older build kept, while it is still kept
    (every turn carries it as `CLAUDE_CODE_OAUTH_TOKEN`, which beats the
    folder), else its own folder's item (what `claude auth login` there
    wrote). Reading the folder first showed another account's meter when a
    `/login` the app didn't make put a second account there; the row's
    email and organization follow the same rule (`wallet::identity_of`).
    `subscriptionType` there
    is the plan name shown ("Max plan"). The endpoint needs `user:profile`:
    a `claude setup-token` token (how older builds added accounts) is
    refused `403 oauth_scope_insufficient` (verified). Such an account is
    read instead from the **rate-limit headers of a one-token Messages
    request** (`claude_probe`: `claude-haiku-4-5`, `max_tokens` 1, about
    twenty input tokens): the answer carries `anthropic-ratelimit-unified-7d-*`
    (`utilization` 0–1, `reset` epoch seconds, `status`) and, by Claude
    Code's own window names, `-5h-*` (verified against a real setup token:
    the 7d headers were present on a 429 from an account at its weekly
    limit, which costs nothing; the 5h ones were absent there and are
    unverified on an allowed answer). Only those headers are kept; the body
    is dropped. It is asked at most every 30 minutes and its check is marked
    `via: "headers"`. When even that gives no figure, the row says, in the
    Mac's words, that it can't be read between turns and that its limits
    show after a turn runs on it, and a scope refusal is asked again only
    every 6 hours. An access token past its `expiresAt` is not used and **never
    refreshed** here (a refresh rotates the refresh token and would sign
    Claude Code out); it reads again once any turn has refreshed it. No
    redirect is followed, and the request's error text is never kept.
    `count_tokens` was tried as a no-spend fallback for setup tokens: it
    carries no rate-limit headers.
  - **Codex** (handshake verified on 0.166; **not** against a signed-in
    account, none was available): `codex app-server` under the account's
    `CODEX_HOME`, `initialize`, `initialized`, `account/rateLimits/read`,
    then killed: no thread, no turn. Signed out it answers "codex account
    authentication required to read rate limits" (verified), said "Not
    signed in".
  - Tokens stay in memory for the one request: never argv, a log, an error
    string or the phone.
- **Total compute** (`agents/compute.rs`, `Inventory.totals`): every
  account at once. Room is only what a reading said: an account counts as
  having room when it is signed in, not out, and its current 5-hour or
  weekly (all models) reading isn't used up; one with no reading is *not
  read*, never room. Per kind of window (5-hour: `five_hour` or 300
  minutes; weekly: `seven_day` or 10080), how many read accounts have room
  and the soonest reset; of the accounts without room, the one back first.
  **Run-out across accounts** (`RunOut`, an estimate) only for an engine
  with 2+ signed-in accounts, every one read, each either out (back at a
  known time) or running out before its reset by its own pace, and none
  back before the last runs out; else nothing. Usage has **one rendering**
  (round 2 review #1, #2, #6, #10): the Usage view's panel (`AgentsUsageView`
  `UsagePanel`), which Settings → Accounts & usage mounts as is, so the two
  can't disagree; the old "What you have" sheet and the ↑/↓ account list are
  gone. The chat header's ring fills to what is left of the 5-hour window and
  its popover shows the same stack (`usageGlance`); the phone's Agents list
  shows the desk sidebar's glance (`GlanceRow`) as one compact card (the
  total and how many accounts it is of, a refill chip, the total bar fullest
  first), and its Settings the glance card above the accounts. The count
  beside the total is the accounts read (`total.counted`): one not read yet
  isn't in the figure, so it isn't counted beside it. The rules everywhere:
  - **Every limit is said as what is left** ("62% left", "Weekly 68% → 53%
    left"), never a bare used figure; only a conversation's context says
    "used".
  - **One name per account** (`accountLabel`, protocol): what the user named
    it, else its email, else its organization, else its plan ("Claude Max"),
    else "Claude Code account". Never "This Mac": where it is signed in is a
    detail ("this Mac's own sign-in"). A second sign-in names the first by
    its key; the chat chip and Runs on use the same name. On the phone the
    glance names each account on its own line, never cut to a stub.
  - **Amber means "needs you"**: a pace line or run-out estimate is
    secondary ink, labelled an estimate, with a small warning mark only under
    10% left; amber for a limit nearly or wholly out, and the headline only
    when there is a choice to make (nearly out everywhere, nothing signed in).
  - **One reorder**: drag on the desk (the grip also moves with the
    keyboard); the phone keeps its ↑/↓, on the same order (`agents.accounts`).
  An older Mac with no accounts list gets `computeView` (`usageSheet.ts`) on
  the phone, worded by the same rules.
- **Plan names only when reported**: Codex's snapshot carries `planType`
  (`Quota::plan`); Claude Code's stream reports none, but its credentials'
  `subscriptionType` does, so a Claude account read without a turn shows
  its plan.
- **Other compute**, detected, never assumed (`inventory::local_compute`,
  cached a minute): OpenCode's binary; Ollama (binary or app) and LM Studio
  (`lms` or the app), each asked over loopback for its model list
  (`127.0.0.1:11434/api/tags`, `127.0.0.1:1234/v1/models`, 800 ms, no proxy,
  no redirects, so nothing leaves this Mac) and said
  "installed, not running" when it doesn't answer. OpenCode is an engine
  (agents can run on it, and through it on these local models), but it
  reports no limits, so it is listed here rather than as an account; its line counts the
  agents on it, and their tokens are in each agent's usage.

**Readings vs estimates.** The rule "only what the engines report, never
estimated" is about *readings* and stands unchanged. A limit's pace is an
estimate and is always said as one, from this Mac's own readings
(`forecast::Sample`, `forecast::rate`); with too little history there is
none, never a default.

- **Pace** (`forecast::pace`, `AccountLine.pace`, the phone's `UsagePace`):
  when a window would reach 100% at the recent rate. From the same samples:
  this account's readings of *this instance* of the window (resets within 30
  minutes of each other) inside the lookback (half the window, 1 hour to 1
  day), a least-squares line extended from the latest reading. Served only
  with at least 3 readings over at least 30 minutes, a rise of at least 1
  point, and a crossing after now and before the reset; an account that's out
  has none. Said as "At this pace you'll hit the limit this afternoon, before
  it refills at 4:00 PM" with "Estimate from 6 readings over 2 hours" under it
  (a part of a day, never a minute it can't know), in the chat header's usage
  popover on the desk (`AgentUsageRing`, ⌘K "Show usage"), Settings → Accounts & usage,
  the phone's Usage sheet and `usage_overview`'s ESTIMATES. The words live
  once in `packages/companion-protocol/src/usageSheet.ts`, shared by the desk
  ring and the phone sheet.

**Limits and routines** (`agents/saver.rs`):

- **An account out until a known reset is waited for, not
  tried** (persona review 2026-11-09, the Adversary): a routine due while
  every account the agent runs on is out until a reset the engine reported is
  held the same way, unless its agent would carry on with the other engine
  (`crossover` not Wait and the other engine ready, as last looked; unknown
  counts as ready). A turn on a lone (or pinned) account that is out until a
  known reset ends before the try (`wallet::pinned_and_out`), and a routine
  that ends on a usage limit whose reset is too far off to retry at is
  `Held`, not `Failed`. A background read that shows room on an account
  marked out clears the mark (and its twins'), when it names the window that
  was out or both kinds, or is Claude's usage answer, which names every
  window that applies (`wallet::back_by_reading`). A limit entry a chat
  brought from another account's folder marks nobody
  (`tab_accounts::own_limit_in`).
- **One warning per window** (`saver::warn_now`, from the minute tick at
  most every 3 minutes): the first time the account turns run on next is past
  90% of a limit, or its pace (an estimate) runs out at least an hour before
  the reset, one notification in the Chief's name (desk; the phone when away
  from the desk) and a line in the Chief's chat. Recorded before it is said
  (`usage_plan::first_warning`, 30 minutes of reset slack): never repeated
  for that window.
- **A model per routine** (`CheckIn::model`; the routine editor's "Runs on",
  `agents_schedule_model`; the Chief's `set_routine_model`): like its other
  routines (`Agent::routine_model`, the default), the agent's own (`same`),
  or one of its engine's. The turn finds it through its tickets
  (`runs::routine_model`), only when every routine in that turn agrees.
**UI.** Settings → Accounts & usage (⌘K "Usage and accounts…"): each
account's reading or "No reading yet", tags ("Plus plan", "Next turns run
here"), and other compute. The phone's Settings shows the same
(`agents.usagePlan`). Wording lives once in
`packages/companion-protocol/src/usage.ts`.

**What can't be done honestly, and isn't:**

- No engine reports limits in tokens, so "how much is left" is only ever a
  percentage, and any token→share conversion is learned and labelled.
- Claude Code reports no plan name; neither engine reports a reading for an
  account no turn has run on. Those accounts say "No reading yet".
- OpenCode reports no limits, so it and the local models it can run appear
  under other compute, never as an account with a reading.
- Accounts are never chosen by refill time: the wallet's order is the
  user's, and failover keeps it. Agents choose between *engines*
  (an agent on Codex vs one on Claude Code) by what resets sooner.
- **"These may be the same account"** (`agents/lockstep.rs`,
  `AccountLine.maybe_same_as`): asked, never counted, when two accounts'
  weekly readings, paired within 15 minutes, share a reset to the second and
  a figure (within half a point) across 3+ pairs, moved at least a point, and
  one of them ran no turn of ours in that span. One line under the meter
  (`sameNotes`, words in `sameAccount.ts`); totals and failover still count
  both. The phone numbers accounts by engine when both
  engines are listed ("Claude 2", "Codex 1": `placeLabel`).
- "Route light work to cheaper models" is an instruction to the Chief
  (delegate to agents on lighter models); nothing reclassifies a turn
  automatically.
- Not verified against live accounts: Codex's `planType` on a signed-in account, LM Studio's model list.
