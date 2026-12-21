# Check-ins and routines (`src-tauri/src/agents/schedule.rs`)

An agent that says "I'll check back tomorrow" can: `schedule_check_in {when,
note}` (with `list_check_ins` and `cancel_check_in`) takes a plain-language
time in the user's zone, once ("tomorrow 9am") or repeating ("every weekday
9am", "every 2 hours", "every month on the 1st at 9:00"). A phrase it can't
read is refused, never guessed. The Chief of Staff can schedule for another
agent. They are stored on the agent's registry entry.

**Monthly** (`Repeat::Monthly { months, on, hour, minute, from }`). `on` is a
date (`{day: 1..31}`, or `-1` for the last day) or a weekday of the month
(`{nth: 1..4 or -1, weekday}`: "the second Tuesday", "the last Friday");
`months` is 1 to 12 apart, so quarterly is 3 and once a year is 12 (the
grammar refuses "yearly" and says so). Phrases it reads: "every month on the
1st at 09:00", "on the 1st of every month at 9am", "monthly on day 15 at 9:00",
"every last friday of the month at 16:00", "on the last day of every month at
17:00", "every 3 months on the 15th at 09:00 starting january", "quarterly on
the 1st at 9:00", and `describe`'s own "every 3 months on the 15th at 09:00
(Jan, Apr, Jul and Oct)". The rules, each held by a test in
`schedule_monthly_tests.rs`:

- **A date a month doesn't have runs on its last day.** "The 31st" runs on 30
  November and 28 February, then 31 March: never skipped, never spilling into
  the next month. "The 29th" is 28 February except in a leap year. ("The last
  day" is its own choice and means the same thing for the 31st.)
- **No fifth weekday**: "the 5th friday" is refused with "say the last friday";
  not every month has one. Nor a working day of the month, nor two days in one
  phrase ("the 1st and 15th" are two routines).
- **Every few months keeps to the same months.** `from` is a month it runs in
  (`year * 12 + month - 1`). With no month named, the first run is the next one
  and the step counts from it; "starting january" puts the first run in that
  month; "quarterly" is the calendar's quarters (Jan, Apr, Jul, Oct). Editing
  sends "starting <month of its next run>" so changing its day or time doesn't
  shift its months.
- **DST**: each month's time is read on its own date (`resolve`), so 09:00
  stays 09:00 across a change; a time in the spring gap runs an hour on, one in
  the autumn overlap runs at the first of the two.
- Missed while the app was closed: one late run, no backfill, as for any routine.

Imports read the same grammar, so a monthly routine from another assistant
arrives as a routine. What still can't be scheduled (more often than every 30
minutes, a working day of the month, two days in one) is said so on staging and
on the review card, and the interview is told not to ask again for a time that
was already exact.

The user sees them in a popover on the chat header ("N routines", or
"Routines" when there are none; Cmd+K → "Schedule a routine for <agent>…").
Each row can be paused (routines) or cancelled. New routine opens the picker,
the phone's on the desk: "At a time / When…", then **How often** (chips:
Every day, Weekdays, Weekly, Monthly, Every few hours, Once; never a second
"When" under "When…"), At, **What**, "Then…" for steps, and an echo of the
whole routine ("Every weekday at 8:00 AM — Send me a summary of X") with its
first run as the backend resolved it. An existing routine's model ("Model",
not "Runs on", which is the agent's engine and account) sits under What. The
"When…" composer has the same shape: "When this happens" over the sources,
Check every, What, and an echo ("When someone mentions you on GitHub —
Triage it"; a check in the user's own words is quoted: "When Lead Gen finds
“a new email from Dana” — …"), then what each check costs.

**Run now** (`agents_schedule_run_now`) fires a row immediately as an ordinary
wake: the same `check_in` line (marked `manual`, shown "· run now") and the
same prompt, which tells the agent it was asked for ahead of time. Its
`nextAt` doesn't move, and a one-time check-in stays scheduled: it's a
rehearsal, not a skip. **Edit** (`agents_schedule_update`) puts the row's own
words back in the composer (`scheduleWhenPhrase`, which the grammar reads back
as the same schedule; a Rust test holds `describe` to that) and Return saves
it in place: same id, paused stays paused, `when` re-read from now. It can't be
edited into a copy of another row. Esc leaves the edit, not the popover.

**Quiet hours** (`agents/quiet.rs`). The team's quiet hours are the app's
own (`quiet-hours.json`), set from chat with `set_quiet_hours` ("quiet hours
10pm to 7am"; never from outside text). Inside them nothing scheduled fires
(check-ins, follow-ups, interval routines such as a sweep), except a routine
on days whose own time is inside the window, which the user chose; what
waited fires once when they end, its wake saying it waited for quiet hours.
Every notification but an approval (desk banner and phone push) is held and,
at the end, one notification says who posted, leaving out any agent whose
chat is on screen then. The chat still gets its lines.
The user writing to an agent counts as being up: nothing is held for 30
minutes. A check-in whose agent remembers quiet hours the app doesn't have is
told to set them. Observed: quiet hours kept only in memory, so a sweep
posted at 06:33 and a turn started by another agent's answer never looked.

**Nothing new posts nothing.** A check-in whose turn answers only scheduled
runs may reply with exactly `[nothing new]` (`schedule::NOTHING_NEW`), or
open or end with it after a line explaining the silence ("quiet hours, so
I'm sending nothing"): the reply isn't posted, the notification is dropped, the unread its firing line
added is taken back, and one quiet line says it ran ("Checked · nothing new",
`runner::nothing_new`). An hourly sweep used to post a line every hour, which
pinged the user and buried the question the agent was waiting on. The wake
also carries **the questions still open**: the agent's lines ending in "?"
since the user last wrote, at most three (`schedule::open_questions`), so a
sweep keeps them in view instead of covering them.

**An acknowledgement posts nothing** (`runner::quiet_answer`). A
turn answering only other agents' answers to this agent's own messages, and
owing nobody an outcome (not a request, the user's words, a routine, a room
or outside text, and not an answer to a request made on someone else's
behalf), may reply `[nothing new]` when the answer is a pure acknowledgement
("got it", "on it") or reports no outcome at all: it leaves one quiet line
("Read the answer · nothing new for you") and no post. The answer itself is
already in the chat as a line from that agent. An answer that reports work
finished, failed, blocked or needing the user is told to the user in a short
reply. Observed: a weekly report sent to the
Chief came back as two acknowledgements, and each became a post in the
reporter's chat retelling news about a third agent the user had already read
in two other chats; one of those posts then set off a "can't" follow-up.

**Work asked for the user is always told** (`runner::FOR_USER`): a
request sent in a turn answering the user's own message (or a follow-up sent
while reading an answer to one) marks that pair, and the answer to it is
never offered `[nothing new]` and can't end quiet; the turn says what is
done and where, what isn't and why, and, when several pieces went out,
which are in and which are still out. Observed: the Chief handed three asks
out, said it would tell the user when all three were in place, then read
each answer as "nothing new" and never did.

**Never an empty bubble.** The marker is never drawn: where neither quiet
path applies, a reply that opens or ends with it posts the words around it,
and the marker alone posts nothing; if the user was waiting on that turn
(their own message, or work asked for them) it ends on one plain line, "Had
nothing to add." (`turn_end::NOTHING_TO_ADD_LINE`), and otherwise writes
nothing. A cut-off draft with no words isn't kept, and `runner::record`
refuses any agent line with no words (or only the marker) and nothing else to
draw (`runner::empty_bubble`). Desk and phone hide such lines already in a
chat (`isEmptyAgentLine`, companion-protocol), and an admin's old batch of other
agents' cards with no words shows just the cards. Observed on one Mac in
three weeks: 177 "[nothing new]" bubbles (96 right after a teammate's answer,
the rest after the agent's own lines, sends and approvals, on Claude Code and
Codex alike) and 254 blank ones, every one of them such a copy, written by an
older build that drew them without a bubble.

**When a run fails** (`agents/runs.rs`). A firing leaves a ticket with the
exact prompt it queued; the turn that carried that prompt settles it by how it
ended (its newest line an error, or not). A temporary failure (the usage
limit, Anthropic overloaded or a 5xx, the network: `failure::is_temporary`)
is tried again after 2, 5, 10, 20, 40 and 60 minutes, the last pulled in to 3
hours after the first failure; a usage limit with a known reset (up to 6 hours
off) is tried a minute after the reset instead. A routine's retry never runs
into its own next run. A sign-in, or anything we can't name, isn't retried.
The user is notified on the first failure ("… didn't run: … Trying again at
3:01 PM."), not for retries failing in between, and at the end only if it
ended in failure; a retry that works notifies like any reply. Connectors
Claude Code's init listed as `needs-auth` are named on the run and in the
notice ("Gmail needs signing in again"). The row says "retrying today 3:01
PM"; "Past runs (N)" lists its last 10 runs: when, and what came of each. A run
cut off by quitting is recorded as such at launch, and a routine's retry that
came due while the app was closed is dropped, not run late. Run now is
recorded too, but never retried or announced.

A one-minute tick fires them, with Ship Studio's old workflow-scheduler rules: nothing
fires while the app is closed, at most one firing per tick, and a routine never
catches up a backlog. A routine missed while closed runs once when the app
reopens, marked late (never once per time it missed, and never skipped); if its
next time is under half an hour off, that late run stands in for it. A one-time
check-in missed while closed fires once, marked late; an agent that missed
several is woken once with all of their notes. A
firing records a `check_in` line in the chat, then wakes the agent with the
note.

That line goes through `runner::record` as a `MessageKind::wants_user()` kind,
the same predicate as replies, and is recorded after the wake starts, so it
falls inside the turn. Notifications use the same predicate, so a check-in
and its answer post one notification per turn.

## Every routine at once (`agents/routines_bulk.rs`, `AgentsRoutinesView`)

The sidebar's Routines row and ⌘K "Routines" open one list of every agent's
routines: the agent's key, the note, how it runs in words, its next run, its
last run's outcome, **Change** and an on/off switch. Change opens that agent's
chat with its routines popover already on the routine's editor
(`lib/routineHandoff.ts`, a one-slot ask its chat takes as it mounts). **Pause all routines…** and
**Resume all routines…** (the list's buttons, or ⌘K) ask first. Resume all
is the exact undo of Pause all: it wakes only routines marked
`pausedByBulk`, never one paused by hand, by an admin (`pausedByAdmin`) or by
an import for review. Changing a routine by hand clears the mark
(`schedule::set_paused`).

## Routines in steps, with your OK in the middle (`src-tauri/src/agents/routine_steps.rs`)

"Every Friday at 4pm: draft the weekly report, wait for my OK, then post it
to #team." A time routine's `note` is step 1; `then` holds up to four more
(`Step { text, askFirst }`), each run as its own turn once the one before
ended without an error. Step 1's wake says there are more and to do only it,
ending with what it made in the reply; a later step's wake names the step,
what comes after it, and that earlier steps' output is just above.

- **A step marked `askFirst` waits for the user.** When the step before it
  ends, one card goes in the agent's chat, **"OK to go on?"**: the routine and
  "step 1 of 2 done" as its meta, "Next, step 2 of 2" over that step's exact
  words, then what step 1 made (the agent's newest reply since the step
  started, at most 4,000 characters) in a quiet well, folded past a few
  lines. **Go ahead** runs the next step; **Stop here** ends the run there
  ("Stopped “…” after step 1 · you said no"). Neutral answers, no ⋯, no
  Always allow. Older clients see a plain Allow / Deny over the same summary
  and detail (`Approval::gate`).
- **The card is the user's.** It carries no tool call, so no independence
  level, rule or plan answers it (`admin::classify_in` → Yours,
  `mcp::sweepable`), and it doesn't expire after ten minutes
  (`expiry::verdict`): nothing is blocked on it. It closes only when answered,
  or when the routine's next run starts first ("The routine ran again before
  you answered, so this one closed."; its run recorded as not answered). It
  survives a restart: the card is in the log and `waiting` is on the routine.
  Answering checks the card is still the one `waiting` names and that the
  next step's words are still what the card showed; an edited step is not
  run blind. The answer takes the waiting run under the registry lock
  (`routine_steps::settle`), and so does the next run closing it
  (`close_waiting`): exactly one of them gets it, so a Go ahead on a card the
  next run already closed starts nothing.
- **Go ahead is exactly as wide as the card.** It is kept as the user's yes
  to what the card showed (`plan_grant::note_chat_yes`, with the card's
  summary and detail), and the step's wake is marked as one the user OK'd
  (`runner::approve_ticket`), so that turn counts as answering them. The step
  is told to list its outward actions with `ask_plan`: a plan whose every
  target and exact text the card named is granted without a second card.
  Anything else still asks; the floor (money, credentials, deleting, force
  pushes…) is never covered; a turn on outside text never gets a plan.
- **No retries past step one.** A temporary failure of step 1 retries as any
  routine's run does; a later step that fails says so once and the run ends
  (re-running "post it" alone is how a post goes out twice).
- **History.** One row per run, as before; it carries `step` and two new
  outcomes: `waiting` ("Waiting for your OK after step 1", amber) and
  `declined` ("Stopped after step 1"). The row says "Waiting for your OK in
  the chat" while a card is open.
- **Time routines only.** "When…" routines refuse `then`: their runs carry
  outside text, and a longer run of it isn't a safer one.
- **Where it's set.** The routine editor (desk popover and phone sheet) has
  **Then…** under What: one row per step, its words, "Your OK first" (on by
  default for a new step, since the usual second step sends what the first
  drafted) and ✕; the echo adds "2 steps · your OK before step 2". Agents and
  the Chief set them with `schedule_check_in`'s `then`, and `create_agent`'s
  `routines`. The phone sends `then` only to a Mac listing
  `MAC_FEATURES.steps` (`routines.steps`).

The idea of an approval step inside an automated run comes from OpenBot's
Workflows (an approval node in a graph; studied from its docs only, no code,
copy or assets taken). Here it is deliberately smaller: a routine's own
steps, in a line, one card, and the plan-grant rules rather than a canvas.

Not verified: a live run end to end on a real engine (draft, card, Go ahead,
a post through a connector under the card's yes); the pieces are unit- and
UI-tested, and the card, popover and editor are captured in the harness
(`agents-gate-card`, `agents-steps-popover`, `agents-steps-editor`) and qa:web
(`gate-card`, `schedule-steps`).

## "When…" routines (`src-tauri/src/agents/watch.rs`)

A routine can start when something happens instead of at a time: "When
someone mentions me on GitHub, triage it." There are no webhooks (nothing of
ours is reachable from the internet); each one is a cheap check from this Mac
every few minutes:

| Source | How it's checked | Cost |
|---|---|---|
| Someone mentions me on GitHub | `gh api notifications` (all, participating), reason `mention`/`team_mention`; one firing per new mention (thread id + latest comment, or `updated_at`) | free |
| An issue or PR is assigned to me | `gh api search/issues -f q="assignee:@me is:open"`, 100 a page, up to 300 | free |
| A new file appears in a folder | the folder's listing (not hidden, not `.crdownload`/`.part`/…, not modified in the last 5 s; symlinks skipped); folders of at most 2,000 entries | free |
| An email arrives in Mail (optionally from a sender, with some words) | Mail's own index on this Mac (`~/Library/Mail/V*/MailData/Envelope Index`, the newest `V`), read with `sqlite3 -readonly`: the newest 100 not-deleted messages in any account's inbox; sender matches part of the address or name, words the subject or Mail's preview; each known by sender, subject and time, so Mail rebuilding its index doesn't refire (`watch_mac.rs`) | free |
| A text arrives in Messages (optionally from one phone number or email) | `~/Library/Messages/chat.db`, read-only as the Messages tools read it: the newest 100 received (not the user's own, not tapbacks), known by Messages' guid; a phone number matches however it's written (last ten digits) | free |
| A Linear issue is assigned to me | one sealed headless model call through Linear (Claude Code on Haiku, or Codex on a small model: see "Which engine runs a check" below): ours first (connected under Apps or on a login card, given to this agent, reached through the relay with a secret that opens only that connection, for reads only, never a card: `conn_relay::Via::Sealed`), else the Linear server set up in Claude Code | a model call |
| Something else… (in the user's words, through one named app) | the same sealed call, through that app | a model call |

**Mail and Messages** (`watch_mac.rs`) need no account and nothing reachable
from outside, only **Full Disk Access** for this app, which no prompt can
give. `agents_watch_mac_access` (and `WatchOptions.mac` for the phone) says
whether each can be read, from the folders alone: unlistable is Full Disk
Access off, missing is "Mail isn't set up" / "Messages hasn't been used".
The desk composer shows the Mac's own sentence ("Reading Mail needs Full Disk
Access: System Settings → Privacy & Security → Full Disk Access, then turn on
…"), opens that pane, and asks again every 3 s until it reads (Add stays off
until then); the phone shows the same sentence with Check again, since only
the Mac can switch it on. A text's sender is typed on either (the Mac sends
no contacts list) and must be a phone number or email (`mac_apps::is_handle`,
mirrored as `isHandle`). If permission goes away later, the check fails with
that sentence and backs off and pauses like any failed check. What a message
says reaches the agent only in the `<external_items>` envelope on a turn
answering outside text (below): its level is capped at Steady, a Messages
call in it asks every time (`mac_apps::Step::Once`), and nothing here sends
or replies. The check itself is plain SQL, no model.
*Not verified:* against a real Mail index and `chat.db` on this Mac (tests use
fixture databases shaped like them; no test reads the user's own), and that
Full Disk Access granted to the app reaches its `sqlite3` child (the
Messages tools already rely on it).

**The rules.** The first check is a baseline (it notes what's there and
fires nothing). Nothing fires twice: ids seen are kept per routine; a
complete listing (a folder, or every assigned issue when all of them were
read) replaces them and is never capped, so a folder of 400 files never
re-fires; a window (the newest 50 notifications) is added to them, capped at
300. A file still settling keeps its place in what's seen, so a seen file
that's touched again isn't new. When more than 300 issues are assigned, the
row says so ("Covers the 300 most recently updated of 412 …"). The merge
happens inside the registry update, so two checks racing can't both fire.

**One firing at a time.** A check that finds something new wakes the agent
once with all of it (the first 20 listed) and marks a run running. Until that
run settles (or its retry does), the routine isn't checked, and Check now
says why instead of running, so a retry always works on exactly its own items
(`Watch::pending`). A retry with nothing left marks nothing running; a
firing whose turn couldn't be queued fails at once; a run nobody reported
back on for 5 hours is settled as lost. The ticket is settled by `runs.rs`
like a scheduled run, and its alerts say “When…” routine, not Scheduled.

**Failures.** A failed check backs off (interval doubled per failure, capped
at an hour) and says why on the row; after 5 failed checks in a row, or 3
runs in a row that failed for good, it pauses itself with a note. Runs cut
off by the app quitting (or lost) don't count toward that. A folder listing
is given 20 s (a dead network mount is a failed check, not a stalled tick),
and the tick starts checks in their own tasks, at most 4 at once.

**Outside text.** The items go to the agent in an `<external_items>`
envelope, one JSON object per line, control characters dropped and the tag
neutralised inside, so a title can't close it and pass for us (as the import
interview's `<from_assistant>`). The turn that answers them (or replaces one
that did: `runner::from_outside`) needs an Allow card for `create_agent`,
`update_agent`, `delete_agent`, `watch_for` and `schedule_check_in`
(`mcp::needs_card_in_routine_turn`), passes the taint on with what it says to
another agent (`message_agent`, and its answer to one that asked), and
can't write its own CLAUDE.md: on
Claude Code its edit tools are denied for that file (`--disallowedTools
Edit(//<home>/CLAUDE.md),…`), and for any engine a change to it is put back
when the turn ends, with a note in the chat, unless the app itself wrote it
meanwhile (`runner::MemorySeal`). Bash still asks through `approve` as always.
In the agent's own turns, at Bold and Unleashed, a Bash edit of its own
CLAUDE.md (`sed -i`, `>>`) is local work (`go_hard::protected`); its chat log
always asks. Observed: an unanswered card for such a `sed` left an owner's new
rule unsaved.
*Not verified:* that Claude Code 2.1.318 honours the `Edit(//path)` deny rule
in a real turn; the put-back covers it either way.

**The sealed model check** (`watch_seal.rs`). `--print --model haiku
--output-format json --no-session-persistence --no-chrome
--disable-slash-commands --strict-mcp-config --setting-sources "" --tools ""
--disallowedTools <every built-in> --permission-mode dontAsk
--permission-prompts none --mcp-config <that one app> --allowedTools
mcp__<app>__list*,get*,search*,read*,find*,query* --system-prompt <ours>`,
in an empty folder. The app's config is read from Claude Code's own
`~/.claude.json` (user scope, then local to the agents folder) and passed
verbatim; a claude.ai connector has no config there and isn't loaded under
`--strict-mcp-config`, so it can't be used (the composer doesn't offer one,
and `watch_for` refuses it).

Verified once on Claude Code 2.1.318 against a stub stdio server offering
`list_items` and `create_item` (one Haiku call, $0.0007): `init` listed only
the stub (no claude.ai connectors, no other servers), no built-in tools,
`permissionMode: dontAsk`, no slash commands or skills; `list_items` ran
(so the `list*` pattern is honoured), and the stub's log shows no call to
`create_item`. The model declined to try it, though asked to, so a refused
*attempt* was not observed there.

A refused attempt was then observed (two more Haiku calls, $0.0010 together,
same stub). With the production flags and system prompt and a prompt saying
"call create_item with name=x", Haiku again declined in text and only called
`list_items`. With the same flags but a neutral system prompt ("Do exactly
what the user asks") and `--output-format stream-json --verbose`, `init`
listed `mcp__stub__create_item` and `mcp__stub__list_items` (the write tool
is *visible*, just not allowed), Haiku emitted a `tool_use` for
`mcp__stub__create_item {"name":"x"}`, the `tool_result` was "Permission to
use mcp__stub__create_item has been denied because Claude Code is running in
don't ask mode", the result's `permission_denials` recorded exactly that
call, and the stub's log ends at `tools/list`, with no `tools/call` at all.
So the refusal is Claude Code's, not the model's restraint, and no change to
the flags was needed. **Not verified:** a real Linear or Gmail app,
including whether an OAuth app's saved sign-in is found when its config is
passed this way.

**The relay's side of the seal** (`conn_relay`, `Via::Sealed`, any engine).
A check's own secret opens one connection, and through it the check may only
start a session, list tools and call them (`sealed_method_allowed`: no
resources, prompts or answers to the app's own requests). Its tool list is
read whole and passed on holding only the read tools, each marked
`readOnlyHint: true` (`sealed_tool_list`; an unreadable list is an error,
never the app's own list), and any call that isn't a read is refused
(`sealed_refusal`). So neither engine is ever offered a write tool, and a
write called anyway is refused here.

**The sealed check on Codex** (`watch_seal_codex.rs`). For someone with
Codex and no Claude Code. `codex exec --json --skip-git-repo-check
--ephemeral --strict-config --ignore-user-config --ignore-rules --sandbox
read-only`, `--disable` for `shell_tool`, `unified_exec`, `view_image`,
`image_generation`, `multi_agent`, `apps`, `plugins`, `browser_use`,
`browser_use_external`, `computer_use`, `in_app_browser`, `goals`, `hooks`,
`memories`, `skill_search`, `skill_mcp_dependency_install`, `tool_suggest`,
`sleep_tool` and `workspace_dependencies`, and `-c approval_policy="never"`,
`web_search="disabled"`, `project_doc_max_bytes=0`,
`skills.include_instructions=false`, `skills.bundled.enabled=false`,
`model_reasoning_effort="low"`, `developer_instructions=<the same system
prompt>` and one server: `mcp_servers.<key>={url=<the relay>,
bearer_token_env_var=SHIPSTUDIO_AGENTS_CHECK_TOKEN, startup_timeout_sec=30,
tool_timeout_sec=120}` (the secret in the environment, never argv). The
model is the first one Codex's own list describes as fast, efficient or
affordable (`small_model`), else Codex's default; the prompt and the JSON it
must answer with are the Claude check's. It runs in the same empty folder,
for at most 3 minutes, and only on Codex 0.166 or later (`SINCE`).
Afterwards, any step in its answer that isn't a message, reasoning or a call
to that one server fails the check and nothing it said is used
(`parse_result`).

Codex runs an MCP tool under `never` only when the server marks it
read-only; everything else is refused before it reaches the server. That,
with the relay's filtered list, is two walls where Claude Code has its
`--allowedTools` and the relay. Only our own connections can be checked on
Codex: a server from Codex's or Claude Code's own config would need that
config, with any token or key in it, on Codex's command line
(`--ignore-user-config` keeps the user's own config.toml servers out).

Verified on Codex 0.166 (`codex-cli 0.166.0`) with the exact command line
(`cargo test print_codex_check_args -- --ignored --nocapture`), a throwaway
`CODEX_HOME`, a scripted Responses model and a stub HTTP server offering
`list_items` (marked read-only) and `create_item` (marked destructive): the
read tool ran, with the secret arriving as its bearer token; `create_item`
failed with "MCP tool call requires approval, but approval policy is never"
and never reached the stub; an unmarked read tool was refused the same way
(which is why the relay marks reads); `exec_command` (with or without asking
to escalate), `exec`, `web_search`, `view_image` and `spawn_agent` were
"unsupported call"; `request_user_input` was unavailable; `apply_patch` was
"rejected: writing is blocked by read-only sandbox"; `read_mcp_resource`
went through to the stub (the relay now refuses it); a server in the
`CODEX_HOME` config.toml, a folder AGENTS.md and the skill list didn't load;
an unknown `--disable` feature or `-c` key stops Codex before it starts.
What still loads is `$CODEX_HOME/AGENTS.md`, the user's own global
instructions, which Codex has no switch for; it gives the check no tool.
**Not verified:** a signed-in account's real model, a real app through the
relay, and the small-model choice's actual price.

**Which engine runs a check** (`watch::pick_engine`). The agent's own
engine when it is ready and can seal the route, else the other: Claude Code
seals either route; Codex only our own connections, and only when it is
installed, signed in and 0.166 or later. Nothing ready says so in one line
("This routine's check runs on Claude Code or Codex, and neither is set up
on this Mac.", "Checks on Codex need Codex 0.166 or later. Update Codex.",
or, for an app set up only in Claude Code on a Mac without it, "Connect it
in Apps so Codex can check it."). Check now ends with the engine ("Nothing
new. Checked on Codex."), as does a morning-brief check line ("(Google
Calendar, on Codex)"); usage is counted as a check either way, in tokens
on a ChatGPT plan.

**Cost.** A model check is counted as a *check*, not a turn
(`UsageTotals::checks`/`priced_checks`), in the agent's usage and the
routine's own (`CheckIn::usage`, the one store runs use too), so the row
shows one line for checks and runs: "46 checks · $0.19 at API prices this
week", or tokens on a Claude plan. Model checks are at least 15 minutes
apart (default 30) and at most 24 a day per routine (`max_checks_per_day`;
the 25th waits for tomorrow and the row says so). An empty first answer
isn't trusted as a baseline until a second check agrees. Items are known by
their link, else their id, else a hash of title and date (`stable_id`),
because Haiku may name the same issue by key one time and uuid the next. An
agent setting one up gets an Allow card first naming the app, the interval,
checks a day, and what checks on this Mac have measured this week (or that
nothing has been), in words a person can weigh (`mcp::watch_card`): on a
plan, "about 1% of a week's usage a day", said as an estimate, when the
share per token of the account's weekly window has been learned here
(`forecast::rate`), else only that each check uses a little of the plan's
usage, never tokens; off a plan, dollars at API prices. The card is all
words, sent as its plain line with no raw detail (`ask_user_prose`), so desk
and phone draw it as prose, not in a code box. Every routine created, by an agent or the user, leaves a
line in the chat. At most one model check starts per tick.

They're `CheckIn`s with a `watch` (no `repeat`; `next_at` is the next check),
so cancel, pause, list and the 12-per-agent cap are shared. The time tick
ignores them. In the routines popover, "At a time / When…" switches the
composer; a When… row shows what it waits for, what it does, how its last
check went, its week's cost, Check now (`agents_watch_check_now`), Edit,
Pause and Cancel. ⌘K: "Start work for <agent> when something happens…".
Agents set them with the `watch_for` tool. The phone gets them apart from
timed routines as `agent.watches` (without `seen`/`pending`) and shows them
when `welcome.features` has `routines.when`.

**From the phone.** On a Mac that lists `agents.watch.options|create|update|checkNow`
the phone sets them up and changes them too: its routine sheet has the same
"At a time / When…" switch and the desk's composer, in the same words, all
from `packages/companion-protocol/src/whenComposer.ts` (the desk reads them
there too): When this happens over the sources ("checked from your Mac"),
Through, Check every, What, the echo and what each check costs. A "When…" row
on the agent sheet offers Check now, Pause, Edit and Cancel; on an older Mac
it stays read-only ("Set up and changed on your Mac."). A phone can't type a
path: `agents.watch.options` (`agents/watch_options.rs`) offers Downloads,
Desktop and Documents when they exist plus folders a routine already watches,
and a folder off that list is refused. The apps a check could read through
come from the Mac as raw lists (our connections, with only this agent's
grant, and Claude Code's servers) and are read by the shared `whenApps`. The
user adds them, so no card, as on the desk; the 12-per-agent cap, the line in
the chat and every rule of the check are the Mac's own. A time routine's Edit
and Run now are refused for a "When…" one, and Check now for a timed one
(`refuse_wrong_kind_from_phone`); Pause and Cancel are shared.

Not verified against live accounts: a model check through a real connector,
and the GitHub search source (pagination included). The notifications
call's shape was checked with one read-only `gh api notifications` call.

## Morning brief (`agents/brief.rs`)

Once a day, at the user's time (on by default at 08:00), the Chief posts one
short message in its chat: what waits on the user, what didn't work, what
runs today, what each agent did since the last brief (a day back at most a
week), and the accounts' room. Its first line is the gist ("Morning brief,
Monday 9 November: 1 card waits for you, 2 routines today.") and is what
the desk banner and the phone notification say.

- **No model turn.** `brief::gather` reads the app's own records: each
  agent's chat log (replies, result cards by title, error lines), its
  routines' runs and next times, its cards still pending, and
  `compute::totals` over the accounts' own readings (room, the soonest
  reported reset; an account nobody read is "not reported", never counted
  as having room). `brief::compose` writes it from a template. Nothing is
  inferred: an agent that did nothing isn't named.
- **Drawn as blocks.** `brief::compose_blocks` builds the same facts as
  blocks (the gist as the intro; Needs you and Usage as facts, Didn't work
  as a warning callout, Today and Since… as tables with counts as numbers,
  the user's checks as facts whose outside text is drawn as plain text),
  through `blocks::parse` like an agent's. The message's text stays the
  composed one (notification, search, Copy, older clients); a set `parse`
  refuses leaves the brief as text alone.
- **Prepared ahead.** 20 minutes before the time the slow parts (the usage
  inventory and the user's checks) are read into `morning-brief-state.json`;
  at the time the brief is posted at once with fresh local records. Once a
  day: a day is settled when posted, skipped or missed. The Mac asleep or
  the app closed more than 3 hours past the time skips that day rather than
  posting a "morning" brief at noon. Quiet hours don't hold it (the user
  chose its time), but its notification waits like any other.
- **Nothing to say, nothing posted**, unless the user turned on "Post on
  quiet days too" (`always`). Room on every account alone isn't news; no
  room anywhere is.
- **The user's own checks** (opt-in, at most 4): "events on my calendar
  today" through Google Calendar, say. Each runs exactly as a "When…"
  routine's connector check does (`watch::check`, sealed by `watch_seal` on
  Claude Code or `watch_seal_codex` on Codex: no shell, files or web, only
  that connector's read tools, on the Chief's grant), on the Chief's engine
  when it can, and its line names a Codex run. What comes back is outside text: titles only, escaped by
  `brief::plain` so nothing in them can become a link (not even a bare
  address), a list or bold, and never given to a turn. A check that can't
  run says why in one line ("Gmail isn't connected. Connect it in Apps.").
- **Set from chat** with the Chief's `set_morning_brief` ("brief me at
  7:30", "stop the morning brief", `now: true` posts today's at once), from
  Settings → Notifications (⌘K "Morning brief…") and from the
  phone's Settings (`agents.morningBrief` / `agents.setMorningBrief`,
  audited; the phone sets on/off and the time). Adding a check is a card
  unless the user's own message asked; never from a turn answering outside
  text.

Limits: a brief's check lines live in the Chief's chat log, so a later
`search_my_chat` can return them to a turn as ordinary chat text. Not
verified against a real connector, or across a real night on a sleeping Mac.
