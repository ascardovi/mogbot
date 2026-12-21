# A routines cap per agent (`agents/routine_cap.rs`)

Answers: **can a routine quietly eat the week's limit?** Not past a cap the
user set. Per agent, off by default: "Pause its routines once it has used
2M tokens this week".

**The unit is tokens, as the engines reported them**, because that is the
only per-agent figure every engine reports for every turn and "When…" check
(Claude Code, Codex and OpenCode; `usage`). Not a dollar figure (Codex and
OpenCode report none, and Claude Code's is at API list prices, not a plan's
bill), and not a share of a plan's weekly limit: engines report limits per
account in percent, never per agent, and what a token is worth of a limit is
only learned, an upper-side estimate that often isn't known at all
(`forecast::rate`). So the cap is never offered or said as a percentage. The
Chief, asked for "20% of my weekly limit", says so and suggests a token figure
from `usage_overview`.

**"This week" is the agent's own week as its Usage tab counts it**: today and
the six days before, turns and checks together (`AgentUsage::summary`), the
same figure shown beside the control. It has no refill moment of its own: it
falls back under the cap as each day's use leaves the week, and
`routine_cap::lifts_on` names the day that happens if nothing more runs (the
Usage tab: "They start again on Tue if nothing more runs"). The plan's own
limits refill on the engine's clock; that is what the Saver holds for, a
separate thing.

**What it stops** (`routine_cap::stops`, `Work`): only unattended work.

- A repeating routine coming due (`schedule::skip_over_cap`, from the minute
  tick): it moves on to its next time with a "Skipped" row ("Skipped: past
  its routines cap (2.1M of 2M tokens this week)."), as a routine due while
  the user drives the agent does; a pending retry is moot. A routine past the
  cap isn't held by the Saver: it is skipped, not waited.
- A "When…" routine: not checked meanwhile (a check can be a model call),
  so nothing fires; one "Skipped" row each time the cap is reached
  (`watch::note_capped`, from `RoutineCap::reached_at`), and whatever arrived
  is found by its first check after.
- Still run: the user's own messages (desk, phone), Run now, Check
  now, and a one-time check-in (a reminder the user set for a moment). The
  control says so.

**Said once each way** (`routine_cap::settle`, from the schedule tick): when
it is reached, one line in the agent's chat with the week's figure, the cap,
when it lifts on its own, that raising or clearing it lifts it now (its
settings, Usage), and that the user's messages still run; when it is back
under (a day left the week, or the cap was raised), one line that its
routines run again. `reached_at` remembers that it was said and is kept
across a change of the cap, so raising it past the week says "back under" and
a change that leaves it reached says nothing new. An agent with no active
repeating or "When…" routine gets no line.

**Where it is set.** The agent's editor, Usage tab, "Routines cap" (desk;
`AgentRoutineCap`): Off and a few token presets (a cap set from chat that
isn't one is listed too), applied at once through `agents_update`
`routineCap` (0 clears), with where it stands this week under it
(`UsageSummary.routine_cap`: `used`, `reached`, `liftsOn`). From chat: the
Chief's `update_agent` `routine_cap` (tokens, "2M", "500k", or "off");
setting or lowering it applies at once, raising or clearing it is a card
unless the user's own message asked (more room for unattended work; see
"Settings from chat"). The phone receives `routineCap` with the agent but has
no control for it yet, and `agents.update` from the phone doesn't take it.

Tests: `agents/routine_cap_tests.rs` (off by default and old entries load;
reached stops routines but never the user's messages, Run now or one-time
reminders; the scheduled skip and its row on a scratch registry; said once
each way; lifts as days leave the week), `AgentRoutineCap.test.tsx`. Looking
at it: `pnpm harness` scenario `agents-edit-routine-cap`.
