# Usage before the wall (`agents/usage.rs`, `agents/quota.rs`)

Grok Bot's bots went silent at the usage limit. Here the limit is said
before it arrives, and only from what the engines report: a *reading* is
never estimated, and no reading means no line. Forecasts are a separate,
labelled thing (see "Usage awareness" below): they never stand in for a
reading and are never shown as one.

**Cost, per agent and per routine.** Each turn's `result` (Claude Code:
`usage`, `total_cost_usd`) or `turn/completed` (Codex: tokens only) is added
to the agent's last 7 days. A Claude Code turn can send more than one
`result` (a helper reporting back), each with the process's cost so far:
it counts once, at the cost it added (`usage::TurnTally`). A turn that finished having run nothing but
routine firings, all of one routine (every check-in each of its tickets
names), is also charged to that routine (`runs::charged_to`, inside the
id-based settlement of `runs::turn_ended`); a turn shared with a person's
message or with a second routine is charged to neither, because one turn's
cost can't be split honestly. An interrupted turn's cost carries over to the
turn that replaces it, as its tickets do, so the routine is charged all of
it; a person's message anywhere in that chain unmakes it. A turn that fails
or is stopped is charged to the agent only.

Claude Code's `modelUsage[*].costBasis` is `"list"`: its dollar figure is at
API list prices, not a Pro/Max bill. So once Claude has reported a plan (a
current Claude reading, `onClaudePlan`), every Claude cost on the desk and
the phone is said in tokens instead ("96k tokens this week"). Without one (an
API-key login) the figure is shown and says what it is, visibly: "$0.84 at
API prices this week", "$3.81 at API prices · 412k tokens · …". Codex
reports no price, so it is always tokens.

**The plan's limits.** Verified on Claude Code 2.1.318 (a subscription, a
Haiku "say ok" turn, $0.004): every stream-json turn emits a
`rate_limit_event` whose `rate_limit_info.unifiedWindows.<window>` carries
`utilization` (0–1), `resetsAt` (epoch s) and `status` (`allowed`,
`allowed_warning` past 75%, `rejected`); an `allowed` event may omit the
top-level `utilization` (`testdata/claude-rate-limit.jsonl`). Codex 0.166's
app-server has `account/rateLimits/read` and the sparse
`account/rateLimits/updated` (`primary` / `secondary`: `usedPercent`,
`windowDurationMins`, `resetsAt`); it is asked once per turn. **Unverified
against a signed-in Codex account**: on this machine the read answered
"authentication required". Codex keeps a limit per model too, each snapshot
naming its `limitId`; only `codex` (or a snapshot naming none) is read, so
another model's limit never shows as "Codex usage".

Readings go into `quota.json` (`agents_quota`), and a window past its reset
is dropped. A Claude event is the account's whole picture and replaces
Claude's reading; Codex's sparse updates merge per window. A reading never
outlives the login it came from: it is cleared when a turn fails signed out,
when Codex refuses the read for authentication, and when a Claude event names
no window and no limit type (no plan on this login). The top-level
`rateLimitType` of an event without `unifiedWindows` is read only when it is
a known plan window, never e.g. `overage`.

The foot of What's in flight (`AgentsQuota`; the sidebar's usage row and the
phone's usage glance are the stacked meter in "Usage wallets") shows "Claude
usage 85% · refills Sat" for the fullest window, amber from 90%, and "Claude out of usage until Sat"
for a used-up one. A figure stands until its reset even when no turn has run
since, and use elsewhere isn't in it, so a reading's age is said: the tooltip
names its day when it isn't today ("reported it Tue at 3:00 PM"), and once it
is more than 6 hours old the line itself says so ("Claude usage 34% · refills
Sat · read Tue"; the phone has no tooltip). The figure is kept rather than
hidden: it is still the latest the engine said, now labelled as such. A
used-up window needs no age, since it stays used up until the reset it names.

A usage-limit failure whose message gave no reset takes the engine's reported
one (`failure::with_reported_reset`). Every reset is said by one rule for the
day: today a clock time, then "tomorrow", the weekday within the week, the
date beyond it. The chat's sentence ("Claude Code is out of usage until Sat at 2:00 PM.",
`failure::clock_phrase`), the button ("Retry Sat 2:00 PM"), the sidebar row
("Out of usage until Sat 2:00 PM") and the foot ("refills Sat") all name
the same day. The wording lives once, in
`packages/companion-protocol/src/quota.ts`, for the desk and the phone, and
in `clock_phrase` for the Mac's own sentences.
