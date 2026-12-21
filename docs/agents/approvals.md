# Approvals

`acceptEdits` lets an agent edit files inside its home and every project
without asking. Anything else Claude Code would prompt for (a shell command
that isn't read-only, a web fetch, an MCP tool like sending email, a file
outside those folders) goes to `approve`, which puts a card in that agent's
chat showing the exact command, file, URL or tool input, and waits for
**Allow** or **Deny**, unless the independence level answers it (local reads
and, at Bold, local work; see "How much agents do on their own"). While it waits, the agent's row says "Needs your OK".

**What the broker trusts** (`agents/broker.rs`). Each turn gets an id, named
by its secret, open until `run_turn` returns. An `approve` call with no
turn, from a turn that has ended or been replaced, or repeating a
`tool_use_id` already asked, is denied at once with no card: those could
only ever be zombie cards. A timeout is never recorded as the user's answer:
a permission card stays live (below), a confirmation is marked expired, and
the agent is told the request expired, not that the user said no. Every turn's
`system/init` is read for its real `permissionMode` (verified on 2.1.318:
`"acceptEdits"`): `bypassPermissions` would mean nothing ever asks, so the
turn is stopped before it acts; a stricter mode (`default`, `plan`,
`dontAsk`) or one we don't know is noted once in the chat and carried on. If
our own server shows `failed` there, its approval tool doesn't exist and the
turn is stopped too.

Codex turns get the same: the turn's secret is what Codex presents to our
server, and Codex's own approval requests go through
`broker::admit` before a card (`codex_app::answer`, request ids named
`codex-<turn>-<jsonrpc id>` because JSON-RPC ids restart with each
app-server).

**Codex answers nothing for the user** (`agents/codex_pins.rs`). A Codex turn
reads the user's own `config.toml`, which can say `approvals_reviewer =
"auto_review"` (the Codex desktop app's default): Codex's own reviewer model
then answers every sandbox escalation and MCP tool approval itself, and none
reaches `approve`, a card or "What it did". Seen on the owner's Mac (16 Dec
2026): every app turn on Codex ran so, and the reviewer allowed `git push
origin HEAD:main`, `gh pr create` and paid MCP calls. So every Codex turn,
whichever way it runs (`exec` or the app-server), gets `-c
approvals_reviewer="user"` and `-c apps._default.approvals_reviewer="user"`
ahead of its other overrides; each app, app link and app tool the user's
`config.toml` names gets the user as its reviewer, and each app or MCP server
(or tool of one) set to `approval_mode = "approve"` is set to `"prompt"`, so
its calls come to the wall, which lets reads through as for every engine
(our own server and the connections' stay pre-approved: they put up their own
cards). On the app-server, `thread/start`, `thread/resume`, `thread/fork` and
every `turn/start` also send `approvalsReviewer: "user"` and `approvalPolicy:
"on-request"` (field names from 0.166's own schema). Codex echoes what it
applied (required in those responses and in `thread/settings/updated`): a
reviewer other than the user (or none), a policy other than on-request, or a
`dangerFullAccess` / `externalSandbox` sandbox stops the turn before
`turn/start` with one line saying so, as `broker` stops a `bypassPermissions`
turn; the same in `thread/settings/updated` interrupts it. Checked on 0.166
with `thread/start` against a config saying `auto_review`, `never` and
`danger-full-access`: unpinned it echoed all three; with the `-c` pin the
reviewer came back `user`; with the thread's own params, `user`,
`on-request` and the profile (or `workspaceWrite`). Not pinned: Codex's
execpolicy `.rules` (`~/.codex/rules/*.rules`, "always allow" prefixes the
user saved in Codex itself): the app-server has no switch for them and
`exec --ignore-rules` would also drop the user's `forbidden` rules. A
`config.toml` for an extra account's own `CODEX_HOME` isn't read for the
per-app and per-server pins (the global reviewer pin applies there too).

**Misclicks.** Allow, Always allow and a session question's options are inert
for 400 ms after a card appears, and a click the keyboard produced counts only
if the key went down on that button, so typing in the composer can never
answer a card (`useCardGuard`). Deny is never held back.

**One answer per card** (`agents/answer_gate.rs`). A card can be answered
from several places at the same moment: the desk and the phone, a typed
"approve it" and a tap, a sign-in finishing as
the user declines. Every answer path (`answer_card` and each kind behind it,
Check again, Save on a secret, a login's
Connect, Decline, Not needed and a sign-in completing, Import and the
playback on an import) first takes the card's
**claim**: one compare-and-set under one lock, keyed by request id, that
wins only if nobody else holds the card and it is still pending on disk. Only
the winner acts and writes; the others get "Already answered: <the winning
answer>." and nothing of theirs runs. So a Slack reply posts once, a plan is
granted only by the Allow that closed its card, an Always rule is kept only
when Always won (the answer is written before the rule), and a turn runs
again once. A winner whose answer is refused (a key that must be typed, an
account that's gone) drops the claim without writing, and the card stays
open. Answers the app gives for the user (a raised level, a rule from chat,
an Always covering other open cards, "Not needed" from What your team needs)
skip a card being answered, and expiry never closes one
(`answer_gate_tests.rs` races every kind on real threads).

Verified against Claude Code 2.1.318: the tool receives
`{tool_name, input, tool_use_id}` and must answer
`{"behavior":"allow","updatedInput":…}` or `{"behavior":"deny","message":…}`.

Two timeouts shape the design, both observed:

- **~60s**: Claude Code's default MCP call timeout. A timed-out approval came
  back to the agent as "Bash is hanging". Turns set `MCP_TOOL_TIMEOUT` well
  past our wait.
- **300s**: Claude Code abandons a *permission prompt* at five minutes
  regardless of `MCP_TOOL_TIMEOUT` (two unanswered cards were both given up at
  exactly 300s, while their buttons still looked live).

**A settings card never expires**: nothing blocks on it, and Allow checks the
settings didn't change since. **A typed yes answers the card**
(`agents/typed_answer.rs`): when the user's own message is a plain "approve
it" / "yes do it" / "allow" and the chat has exactly one open card (not a
sign-in, secret, session question or import card), it is allowed as their
answer, with "Allowed from your message". Only the user's send gets there.

**One yes for the whole plan** (`ask_plan`, `agents/plan_grant.rs`). Observed:
the owner, at Bold, typed "YES" to the Chief's plan (redeploy production on
Vercel, one GitHub issue, two comments); the Chief told the agent doing it
"each action may still show an approval card", and each did. Now an agent
with several outward steps ahead lists them once: `ask_plan {actions: [{kind,
target, summary}], why}` raises one card, "Do these under your name?", a
numbered list with Allow / Deny (desk, Needs you, the phone, or a typed yes, as
above). When the user's own typed yes had no card to answer
(`commands::agents::send_as`), the agent's reply just before it is kept for
15 minutes, and an `ask_plan` from the turn answering that yes is granted
without a card if that turn answers the yes alone (no other agent's request or
app note batched with it: `runner::users_message_alone`, else the card asks)
and every action's target is named in that reply ("Your yes
covers, for an hour after the last of them: …"). Allow makes a **plan grant** (in memory; a restart
forgets it): each action matched on its kind (push, pull request, merge, issue,
comment, release, deploy, publish, post, send, request, github) **and** its
target (`owner/repo` from the checkout's remotes or `-R`, the folder or
`.vercel/project.json` name, a deployment host named after the project, a
connector's `owner`/`repo`/`channel`/`project`, a browser page's host), for an
hour from the OK and again from each covered action, never past 8 hours
(`LONGEST_MS`; a 12-post batch outlived a fixed hour), each listed action once (the same call again, a retry, still
passes). `message_agent` carries the grant to the agent it hands work to, and
on down the chain (never from a turn answering outside text). Each covered
call runs without a card and leaves "Under your OK · <summary>" in "What it
did" and the chat. Production deploys, pushes to main, posting, sending and
GitHub writes can be on a plan. **Never covered**: `sudo` and system tools,
the Keychain and credentials (`gh secret`, `vercel env`, connector tools
naming keys, tokens, passwords), payments (Stripe, payment APIs, connector
tools that pay, charge or refund), anything that deletes (`rm -r` outside the
work folders, `gh … delete`, `vercel rm`, a connector `delete_…`), force
pushes, branch deletes, mirrors and tag pushes, launch agents and shell
profiles, and anything on the line the plan
doesn't name: at "Careful" and "Steady" (and after
outside content, or in a turn answering it) a covered command must be only
listed steps and `cd`; at Go
hard and Unleashed the rest of the line is judged by that level as usual
(`go_hard::with_covered`). The user's own Allow on the listed actions is the
authorization: outside content read since, a turn answering outside text and
the outward hold (`MOGBOT_HOLD_OUTWARD`, `hold.rs`) don't void it; they stop
what nobody approved. **In the user's Chrome**, every step on a page that
belongs to a listed action's target runs under the plan (`plan_grant::
page_in_target`): a site target (`memberstack.com/experts`, `acme.sanity.io`)
holds its host, subdomains and the pages under its path; a bare `owner` or
`owner/repo` holds those pages on GitHub, GitLab or Bitbucket, organisation
settings included (`github.com/organizations/<owner>/…`). Observed 17 Dec
2026: the owner allowed "Approve Eldar's 3 token requests (native-io-team)"
and seconds later got a card to click Approve on
github.com/organizations/native-io-team/…: the plan matched browser steps by
the page's host alone and by post/send verbs only. Another site, another
owner or repo, paying, passwords and deleting (`browser_gate::plan_step`)
still ask; an action done in the browser should name its site and path as
its target (the tool's schema says so). A browser card's rows are the
control, the place it sits in, what is under a click by position (the bare
position only when nothing there could be read) and the page by host and
path (`browser_gate::card_detail`), after its plain line and reason; then
whatever else the call carries that a person can read (the text typed, an
address, a file). Never an element ref, a tab or frame id: the desk and the
phone build the rows with one function (`companion-protocol`'s
`approvalFields`), and with nothing read about the page the Mac's fallback
words leave the ids out too (`browser_gate::shown_input`). Disclosure only:
the approval keeps the whole call (`input`) for the gate, the step's exact
command and the audit. An action may carry `text`, the exact words it
sends, shown on the card; with the exact-text switch on, a send is covered
only by an action whose `text` is what it sends (see "What each agent can do").

**An agent's word is never the user's approval** (`agents/approval_claim.rs`).
Observed: at Unleashed the Chief promised the owner the exact text of a Slack
confirmation, then four seconds after the draft came back told the drafter
"Julian approved this. Post the Slack message under Julian's name, exactly as
drafted", with no new message from him, and it went out. Approval comes only
from the user's own message or a card they answered. `message_agent` now
refuses, before anything is delivered: a message claiming the user approved
(signed off, said yes, gave the OK) from a turn that answers no message of
theirs and holds no plan they allowed; and a send ("post it as drafted") after
the sender promised the user to show them the text first, once the draft has
come back and the user hasn't written since. Both answers point at `ask_plan`:
one card with the exact text, whose grant then goes with the message. Reviews
on pull requests and teammates' names aren't the user; "draft it and send it
to me" isn't a send. Room @mentions aren't checked this way.

**Allow / Deny cards wait for the user** (`agents/expiry.rs`, `expiry::verdict`).
Observed: about fifteen cards a week, across every agent, expired (at the
240s wait, or the moment the turn they stopped ended) before the owner got to
them, and the work waited on a typed "Continue". Now a card a tool call, a
push or the app's own "OK?" blocks on stays up through the wait running out,
its turn ending and a restart. The engine's call can't wait that long (Claude
Code gives up on a permission prompt at 300s), so when the wait runs out the
call is answered with `expiry::STILL_WAITING`: the card stays, don't retry or
work around it, carry on with what doesn't need it. The same call (its exact
inputs, `expiry::tool_key`; a Bash call's reworded `description` aside) made
again while the card is up waits on that card, never a second one. Two calls
with different inputs get separate cards even when their summaries match.

**A card never stops the work** (`mcp::PARK_GRACE_SECS`, `runner/parked.rs`).
The owner, 17 Dec 2026: "when I ask Mogbot, it just runs into a card and then
just forgets"; on his Mac 288 cards were allowed after the agent had stopped
waiting, 113 expired, 91 were never answered and 143 jobs stuck. A call that
needs the user's OK now waits a 20-second grace (a tap at the desk or phone
runs it inline, as before), then is **parked**: the engine is told "Parked,
not refused… carry on with everything else, don't work around it by another
route, list it under Waiting on you", and the turn goes on, every engine
alike through the one broker path. The card record (call, plain words, when,
conversation) is the parked state. The turn ends on one line under its
reply, "Waiting on you: … · …" with **Review**, which opens Needs you on that agent's first open card (`NoteFix::Waiting`), so it's
there even if the model forgets to say it. A late Allow grants exactly that
call once and starts a turn **in the conversation the card was raised in**
(`runner::enqueue_app_in`; queued behind a turn already running); a late Deny
starts one telling it to adjust and report. **A handed-off job never leaves
the user a card to hunt for in the teammate's chat**: what a teammate parked
goes back up with its answer (taken out of its chat, the answer says
"Waiting on the user's OK, on one card in <asker>'s chat"), the hand-off
record settles as "waiting on you", and the chat where the user asked ends on
ONE go-live card, "Do these under your name?", listing every outward step
left for the job, each named with the agent that prepared it (its own parked
steps merged in). A browser step's line is its card's title and its reason
("Ops: Click “Save” on example.com · would submit it as you",
`browser_gate::step_line`), never the summary's first line alone. Its steps are kept beside the chat (`parked.jsonl`), so an
answer days later still knows them; Allow grants each step exactly as it was
asked (a plan, a call, or a card's ask) and hands it back to that agent as a
hand-off, whose answer comes back to report (`runner::go_live`). **That
go-live card is the only card such a step gets.** The owner, 18 Dec 2026: "it
keeps asking me"; of that day's 26 cards, 13 were a teammate's ask shown a
second time (a card in the teammate's chat with "<name> is waiting on your OK
in its chat" in the Chief's, closed when its turn ended and raised again on
the go-live card; never two open at once, but two interruptions for one
ask). Now an ask from a turn that answers another agent alone and owes it an
answer (`runner::straight_to_go_live`: `delegated`, and an asker that still
exists) is set aside the moment it is made (`runner::set_aside_now`): the
call is parked at once with no grace, its record in the teammate's chat is
written quietly and closed as "the agent moved on" in the same step, no
pointer line and no notification go out, the same ask made again in that
turn raises nothing (`runner::set_aside_already`), and the step waits in
memory for the turn's end, where it goes up as before. So Needs you counts
the ask once, on the go-live card, and one answer there settles it. What
this gives up: the 20-second inline tap in the teammate's own chat, and a
quit in the middle of that turn drops the step (its card is already closed;
the agent was told "parked" and asks again when it next needs it). A turn
with the user's own message in it keeps its card and grace, and so does a
card the go-live card can't grant (`parked::item_for`). A step set aside
early whose asker is gone by the turn's end gets its go-live card in the
teammate's own chat. The parked
path only ever follows a card: what the level answers locally never parks. A **late Allow** (`mcp::answer_late`,
through the one-answer gate like any answer) grants exactly what the card
showed, once: the tool call with the same input, or for a card with no tool
call behind it (a push) the same ask by its key (`mcp::grant_card_once`), so a
push whose commits changed since is a new card. "The same input" leaves out
the one field that doesn't run, Claude Code's `description` beside a Bash
command (`mcp::what_runs`): observed (2026-11-25 to 12-16), 79 of 204 late
Allows on "Run a command" ended in a second card for the very same command,
because the retry reworded that label, so the user was asked twice. A "sends
data to <site>" card allowed late (here or on a go-live card) also keeps its
word, "Allow lets it send there again without asking, until the task
finishes": the site is allowed for the one turn that Allow starts
(`data_out::carry`, taken by `data_out::begin_turn`, lapsing after an hour).
Observed 18 Dec 2026: one site asked three times in four minutes, each Allow
granting a single exact call while the agent's retry differed (a header
added after a 406, then the same call again after a 502). What that covers
is unchanged: data written on the line to that site, never a file, a
credential, another method or another site. The allowance waits for
that turn: a turn answering outside text or one in another conversation that
starts first doesn't take it, and on a go-live card only a site the step's
own words named is kept (a push that also posted somewhere is granted as
that one call, no more). It leaves the line "Allowed
after it had stopped waiting · <title>. Picking it back up." and queues a turn
telling the agent the user allowed exactly that and nothing else. A late Deny
just records the No. **Stop** withdraws an agent's open cards as "Expired —
the agent moved on" (`Moment::Stopped`): the user ended that work and a late
Allow must not restart it. A card nobody answers in a day
(`CARD_STAYS_SECS`) closes the same way, with one line, "Expired unanswered:
<what>. Ask again if you still want it.", that the agent's next turn is also
told (`runner::tell_expired`). Several in one sweep are ONE line per
conversation, "N requests expired unanswered" with Show listing them, and the
next turn is told once, naming the first five "and N more"
(`expiry::expired_notes`); on the owner's Mac the first launch had written 64
lines into one chat. A run of older one-per-card lines folds the same way on
display, desk and phone (`foldExpiredNotes` in companion-protocol); the log is
never rewritten. Sign-ins and secure input don't block
a turn: they close after 10 min (`CARD_EXPIRY_SECS`) as "Maybe later", become
a one-line receipt (desk and phone), count in no badge, and the same ask is
refused without a card for the rest of that task, until the user next writes
to the agent, **or the Chief passes on the user's own request to
it** (`runner::relay_lifts_expired`). A sweep runs at launch and every minute.

**Except a plan** (`expiry::stays_open`). Observed: the owner asked for a
pull request from the phone and put it away; the "Do these under your name?"
card came up seconds later, expired four minutes after that, and the agent
could only ask to be told again in chat, which the Chief then relayed in
every sweep and brief that morning. A plan card now stays up after its wait runs out, its
turn ends or the app restarts, until it's answered; the agent is told it's
waiting (`plan_grant::WAITING`: parked, carry on, no second card), and the
same plan asked again while it's up raises nothing new. Allow then grants the
plan where it's answered and wakes the agent to do it (`mcp::answer_late`).

**A delegated agent's card is pointed to where the user is talking.** When an
agent working on another agent's request (no user words in its turn) raises an
Allow / Deny card, the Chief's chat gets one line, "Planner is waiting on your
OK in its chat: …", whose name links to that chat (`runner::point_to_card`).
The card itself stays in the agent's chat (and the bell, and the phone).

So approvals are asynchronous. `approve` waits 20s. If you haven't answered,
it tells the agent the step is parked and to carry on, and **the card stays
live**. A late **Allow** grants
that exact tool call once (same tool, same input; a Bash command's
reworded `description` doesn't count) and queues a turn telling the
agent to carry on; its retry goes through without a second card. **Deny** is
one click and just records the answer. **Deny with a note…**, in the card's
… menu (as on the phone), declines and hands the
agent what you typed: as the deny message while it waits on the card, or as a
queued turn when it doesn't; the card keeps it ("Declined · “…”").
Live cards survive restarts, because the
tool and input are stored on the card. The app's own confirmations (delete
an agent) do expire, since they only mean something while asked. The sidebar
shows "Needs your OK" while any card is open (`pendingApprovals`).

**Answered where you are.** Other agents' cards are answered in Needs you
(above); the chat you're in shows its bar, "N things need you" (or "N more"
beside its own card) with the agents' names and **Review**, counted from the
registry's `pendingApprovals` (`needsYouRequests`), so nothing is estimated.
Answering it there answers it everywhere (one request id). The phone has its own
Catch up tab (unchanged for now). A run of the same request from one
agent with nothing of yours between says "2 of 3 similar requests" on each
card, counted from the cards that have arrived, never from how many might
follow (`approvalSeries`).

**Allow all.** With more than one Allow card shown, the bar under the open
panel offers **Allow all** beside Done, and an agent's row with more than one offers its own. Either
asks first on one confirm line (at the foot of the panel, right above the
bar) with the counts by kind ("Allow 7 requests? 4
commands, 2 file changes, Send an email · Gmail", or "Lead Gen: Allow 3
requests? …"), then answers each card shown with Allow, one after another,
through the same command as a single Allow (`allowAllCards` /
`allowAllLine` in `lib/agentRequests.ts`). Login and secure input cards,
session questions and import cards are never included, and cards further
back in a chat (not shown) aren't answered. A card that fails stays waiting
and the count is toasted. Desk only; the phone answers one card at a time.

**Always allow** (`agents/permissions.rs`). A permission card can offer a
quiet "Always allow …" beside Deny / Allow, scoped when the card is made and
stored on it, so the UI can only accept that scope, never widen it: a Bash
command's leading words (`npm test`, `git push`, `npm run build`), or the exact
command for wrappers and risky programs (`sudo`, `rm`, `bash`, `curl`…) and for
anything whose second word is a flag; one exact host for WebFetch; one
connector tool; web search. Never Bash, Write or Edit as a whole, and never on
The app's own confirmations (delete an agent has no tool call, so no
scope). A command only matches if it is one plain command: `;`, `&`, `|`,
redirects, `$`, backticks, parentheses, backslashes and line breaks all ask
again, so `npm test && rm -rf ~` never matches `npm test`. Rules are stored per
agent (`Agent.permissions`); each auto-allowed call leaves a muted `note` line
("Allowed automatically: npm test · Always allowed"); the agent editor lists
them under Permissions with Revoke. A card answered this way reads "Always
allowed · npm test" (`Approval.alwaysAllowed`, with `always` set to the rule).
Adding a rule also answers every other open card from the same agent that it
covers (`mcp::covered_by`), through the same path as Allow: a live waiter is
woken, and a card nobody waits on any more gets a late Allow that wakes the
agent.

**Said in chat** (`agents/remember.rs`). A user who typed "ur always allowed
to do those" kept getting the same cards: only Always on a card recorded a
rule. Now every agent is told (prompts.rs, Work) to call
`remember_permission { tool_or_pattern, scope: "this agent" | "team", quote }`
instead of only saying OK. Rust decides, not the prompt:

- **Provenance.** Only in a live turn (`broker::is_live`) whose latest input
  is a message the user typed in this agent's own chat, desk or phone
  (`runner::enqueue_typed` from `agents_send`; `runner::typed_input`). Another
  agent's message, a routine, a room, outside text (or a turn tainted by it),
  a note the app queues (`runner::From::App`: late Allow, declined login) and a
  message the app writes from a button ("Say hi") carry no typed words. `quote` must be whole words
  of what they typed, must say it's for good ("always", "from now on", "every
  time", "without asking"…; `FOR_GOOD`), and for scope "team" must name the
  team ("the team", "everyone", "all agents"; `TEAM_WORDS`): "yes do those"
  is a yes to the card, not a rule.
- **Only a card they saw.** The rule is the `always` scope a card in this
  chat offered, found by tool name, command, host or label. Nothing broader.
- **Never the floor** (`go_hard::floor`): Bold's ask list for commands and
  files (push, publish, deploy, send, `sudo`, deleting outside the work
  folders, credentials, system files), every browser action, and every
  connector call Bold asks for (`connector_asks`: sends or posts, pays,
  deletes, deploys, code-host and database writes) plus payouts, wipes and
  credentials (`remembered_floor`). A rule for one is refused; a call on the floor still asks
  whatever a remembered rule says (`remember::covering`). Updating the
  user's own records (`upsertSocialPosts`) is off the floor. Rules chosen on a
  card are unchanged; choosing Always on a card for a remembered rule makes it
  the card's.

A remembered rule is a `Rule` whose scope has `said` (the quote); "team"
rules live in `remembered-permissions.json` in the agents folder and cover
every agent, always under the floor. Recorded, it leaves one note,
"Remembered: Lead Gen can always … · Undo" (`AgentMessage.remembered`, whose
`active` is read from the rules on every read), and answers the open cards in
that chat it covers, which read "Allowed by your rule · …". Undo, desk or
phone, is `agents_revoke_permission` (`agents.revokePermission`), which also
takes team rules back and re-emits the line as "Undone". Team rules show only
on their line: there is no settings list for them yet.
