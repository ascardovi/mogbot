# How a turn runs (`src-tauri/src/agents/runner.rs`)

Each agent has an inbox. A message from you or from another agent is queued; if
the agent is idle a worker drains the inbox, so everything that arrived while it
was busy becomes **one** next turn. A turn is one process:

```
claude --print --output-format stream-json --verbose --include-partial-messages
       --session-id <uuid> | --resume <uuid>
       --permission-mode acceptEdits
       --permission-prompt-tool mcp__app__approve
       --mcp-config <app support>/agent-bridge/mcp-<random>.json   (0600; see below)
       --allowedTools mcp__app
       --append-system-prompt-file <file: voice + role + team rules>
       --add-dir <projects root> --add-dir <each external project>
       --disallowedTools 'Edit(**/.git/**)' 'Edit(**/.shipstudio/**)'
                         'Edit(/<each added dir>/**/.git/**)' …
                         'Bash(git config core.hooksPath:*)' …
cwd = the agent's home, prompt on stdin, MCP_TOOL_TIMEOUT raised (see below)
```

**What a turn may write.** Its cwd and every `--add-dir` (the whole projects
root and every external project — not only a bound agent's own project;
narrowing that to the bound project is a product decision still open), minus
any `.git` or `.shipstudio` folder anywhere in them. Claude Code gets that as
deny rules: relative ones for its cwd and absolute `//` ones per added folder,
because a relative rule doesn't reach an `--add-dir` (verified on 2.1.318: a
Write into each is refused "denied by your permission settings", including in
an added folder whose path has a space and a comma). The rules cover the file
tools. For the shell there are also `Bash` deny rules for persisting the git
settings that make a later `git` run execute a program (`core.hooksPath`,
`core.fsmonitor`, `core.sshCommand`, in every `git config` scope); a deny wins
over any allow in the user's own settings. Those are prefix rules, so other
ways of writing into `.git` from a shell (`echo … > .git/hooks/x`, `cp`, an
interpreter, `git -C dir config …`) aren't matched; they aren't silent either,
since in `acceptEdits` every shell command asks through `approve` unless the
user's settings allow it. Treat all of this as defence in depth, not a
sandbox. Codex gets the same as a permissions profile (below). The copy-per-task commit is made by the app at the end of the
turn, never by the agent (`task`).

There is no long-lived process per agent, so twenty idle agents cost nothing.
The user's own Claude Code MCP servers and settings still load, which is how an
agent reaches Gmail, Calendar, Slack or anything else you've connected.

From the stream:

- every **top-level text block** streams: its text deltas (`stream_event`)
  build a draft sent as `agents://draft {agentId, id, text-so-far}` at most
  every 40ms, and the complete block is recorded under the draft's id, so the
  finished message takes over the same bubble (`agents/stream.rs`, tested on a
  captured real stream). Sub-agent text, streamed or not, is internal and is
  dropped. Stop mid-reply keeps what streamed, as a message marked `stopped`;
- on the desk the store applies draft and status events once per frame (the
  newest per agent), the reply is revealed at the display's pace as on the
  phone (`useReveal`: whatever is queued over ~260ms, never under 45
  characters a second; the finished message carries on from where its draft
  had got to), and only the block being written is re-parsed and redrawn
  (`createStreamingSegments`, `ProseRun` in `AgentProse.tsx`);
- while words are arriving the typing dots are hidden; they and the activity
  line come back between text blocks, while tools run, once the gap has
  lasted 0.7s (a blink of them between two blocks read as a flash);
- every **tool call** only updates the line under the agent's name ("Editing
  PricingTable.tsx", "Messaging Finance"); it never becomes a message;
- `system/init` confirms the session id, which is stored for the next `--resume`,
  and is checked against what we assume (`agents/broker.rs`, see Approvals):
  the permission mode it really runs in and whether our own MCP server started;
- an `is_error` result, or any exit without a `result` event (a crash, or
  output that wasn't stream-json, even with exit code 0), becomes an error
  line; a crash keeps what had streamed, marked `stopped`. `agents/failure.rs` words the two states people actually hit in
  Agents' own terms and tags the line (`failure`): "Claude Code is out of
  usage until 3:00 PM." (`usage_limit`, with `resetsAt` only when
  Claude Code printed an epoch, or a clock time in this Mac's zone; a time in
  another zone is quoted, never converted) and "Claude Code is signed out."
  (`signed_out`), and an engine that's gone from the Mac as `engine_missing`
  ("Claude Code isn't on this Mac any more…", with **Install Claude Code**).
  The network ("couldn't reach Anthropic over the network"), the provider's
  own trouble and a conversation too long to carry on are worded too; a
  sentence the app already wrote is kept, and raw output (exit codes, stack
  traces, JSON, os errors) is logged and said as "stopped with an error it
  didn't explain", never shown. The row's words and each kind's one button
  are shared with the phone (`companion-protocol/src/failures.ts`); the whole
  list is docs/design/failure-states.md. The agent's registry entry
  carries the tag while the error is the newest line (`Agent.failure`, cleared
  by anything said after it), so the sidebar shows "<reason> · didn't finish"
  (the reason first, over up to two lines) with a red dot, or "Out of usage until
  3:00 PM" quietly with no dot at all (amber means needs you, only), and
  What's in flight lists it under Needs you with its remedy.

**A conversation survives its engine's copy.** After every turn the app keeps
its own 0600 copy of the agent's current transcript in `<home>/.session/`
(`agents/transcript.rs`; only the current conversation's), and before a resume
it puts the most complete copy it has (the longest, then the newest: transcripts
only grow) where the engine will look: the account folder the turn runs with
and, for Claude Code, the folder of the directory it runs in
(`projects/<cwd with every non-alphanumeric as ->`), so another account, a
bound agent's new copy of its project, or a deleted `~/.claude/projects` (seen
on 2026-11-06: 62 "is gone" restarts in a day, none of those transcripts left
on disk, no account switch and no change of folder) no longer start it blank.
A pick-up after a restart counts the app's copy as on disk.

A vanished session (`--resume` → "No conversation found") is replaced once with
a fresh one, only when the engine never started the conversation (its errors
can mention an MCP server's "session not found"). The new one gets a recap
(`with_recap`): the newest ~30 exchanges or ~6k tokens of the visible chat
since the last fresh start, each message up to 2,000 characters, the agent's
own reports, errors shown to the user and its approval cards included, then
what is still open (cards waiting, questions unanswered), and it is told never
to ask the user to repeat any of it; `search_my_chat` reaches further back.

**Do it, don't ask.** Every agent's prompt (`prompts::AGENCY`) has it look
before asking (`search_my_chat` over its own chat, a teammate's, or with
`agent: "team"` every agent's chat and memory at once, for the Chief
and at Bold; memory; logs; its tools; then the user's own accounts and
assistants in their Chrome: Gmail, X, Grok), asks the Chief to search the
team when it isn't the Chief, and only then asks the user, one question, with
its own pick and why when the choice is really theirs. It never treats
"I have no X tool" as an answer while the access chain has a browser left,
never pre-declines a send (the app raises the card), and answers "is it good?"
with an end-to-end check and proof. A reply that gives up anyway ("I have no
Slack tool", "they'd need to say yes", a tool name in the user's chat) earns a
hidden note at the start of its next turn in its own chat (`agents/agency.rs`,
beside `share_text`'s): nothing shown, nothing re-run on its own. At Bold
and Unleashed a needless question gets one too ("Want me to…?", "Should I
file those too?", "or would you rather send them yourself?"), unless it is
about the floor (money, credentials, deleting for good, production or main,
or exact text the user wants to see). The level's own section says the same
(`independence::NO_ASKING`): a yes they gave covers every step, a rule they
set ends when they lift it, and a CLAUDE.md written for their other tools
(Claude Code loads `~/.claude/CLAUDE.md` into every turn) adds no asks.

*Switched off and removed 16 Dec 2026: the app adds no follow-up after a turn; an engine finishes what it was asked in the turn. Follow-ups recorded before then never run, and the update's migration removes them.* **Promises kept** (was `agents/follow_up.rs`). A reply that ends on an explicit
commitment to act now or next ("I'll check Slack for that thread next", "Let
me run the audit") with no tool call after it, and nothing it waits on (no
`message_agent` this turn, no check-in it scheduled, no open card), gets a
**follow-up**: a one-time check-in a minute out, marked `followUp`, under
"Coming up" in What's in flight as "Said it would: “…”". It fires like
any check-in (retries, quiet hours, take-over) with a wake that quotes the
reply and says to do it now, or answer `[nothing new]` if done or no longer
wanted. Not a promise: a question, anything waiting on someone else ("once
you send it", "when Finance replies"), a stated later time (that's
`schedule_check_in`), "I'll let you know". Bounded: only after a turn that
answered the user or an agent's reply in the agent's own chat (never a
routine's, check-in's or follow-up's own turn, a room, outside text, or a
request it owes another agent), one waiting per agent, three a day. The user
writing first folds it into their turn as a hidden note.
Observed: a Slack check promised one evening hadn't started the next day.

**"Can't" checked against what the app knows** (`agents/team_reach.rs`).
`who_can_reach` answers, for the caller and then the team, from the app's
own facts: connectors the engine listed at the agent's last turn, connections
granted to it, and whether its turns get the user's Chrome or the agents'
browser for the service's site. A reply saying "I can't read Gmail" (first
person or the team's, about reading or reaching a service the catalogue
knows) while any of those says otherwise gets the same follow-up, naming who
can ("Said “…”, but the app knows a way in: Inbox: the Gmail connector…"), so
the agent corrects it by doing it or handing it over. "What you can do here"
says a missing line isn't "can't". Observed: the Chief said it couldn't read
Gmail while another agent was reading it. Two kinds of "can't" aren't
checked: one passed on from another agent ("the Chief reports that…", "told
me", "according to"), and, against browser ways only, one about the browser
itself ("your Chrome isn't connected", "signed out in the agents' browser"):
the app knows a browser is switched on for an agent, not that it's connected
or signed in now (`follow_up::about_the_browser`). Observed: an agent passed
on the Chief's correct "your Chrome isn't connected", was sent back to check,
and told the user its own line was wrong. Likewise, in "What it did" a Claude
in Chrome call Claude Code refuses because no extension is connected reads
as tried and failed, never "it wasn't allowed".

**Stop** ends the turn and drops the queue; it leaves a quiet
"Stopped" note (your doing, not a failure). A turn is capped at 3 hours.

## Several conversations with one agent (`src-tauri/src/agents/conversations.rs`)

Answers: **can I keep several threads going with one agent, each its own
chat, without it forgetting what it knows?** An agent has a list of
conversations. Each has its own engine session and its own chat; the agent's
instructions and `## Memory` (its CLAUDE.md, read by every turn) are shared by
all of them, so whatever it remembers in one it knows in the others.

- **The log stays one file.** Every line in `messages.jsonl` says which
  conversation it was said in (`AgentMessage::conversation`, stamped by
  `store::append_message` when a line doesn't say: the conversation the
  agent's engine has loaded). A line written before conversations says nothing
  and is the first conversation's (`conversations::FIRST`), so the existing
  chat *is* the first conversation: no migration step, nothing moved, nothing
  lost, and an older build still reads the whole log (interleaved). Cards,
  answers, search and the recap keep working on the one log. A conversation's
  chat is `store::conversation_page` (`agents_messages` with `conversation`;
  without it, every line, as an older phone asks).
- **The list** is `<home>/conversations.json`: title, `named` (the user renamed
  it), when it started and last moved, a preview line, which routines belong
  to which conversation, and `current` (where the user is: what a chat opens
  on, and where a message sent without naming one goes). Absent, the list is
  the first conversation alone, titled from the first thing the user said in
  it. A conversation is named by the first message the user sends in it
  (`conversation_title::auto_title`, no model call: the first sentence of its
  first own line, without Markdown, quotes or openers like "can you" and
  "please", sentence case, at most 40 characters cut at a word, no trailing
  punctuation) until they rename it; renaming to nothing gives it back to its
  first message. An automatic title an older build stored is tidied the same
  way on read, and the desk and phone tidy one from an older Mac
  (`conversationAutoTitle`; both held to `conversation-title-cases.json`). A
  typed name is shown as typed (up to 60 characters). At
  most 200 per agent (refused past that; nothing is ever dropped).
- **Sessions.** The agent's own session fields (`session_id`, `new_engine`,
  `context`, its session on the other engine while `away`) belong to the
  *loaded* conversation (`Agent.conversations.loaded`, absent for the first);
  the others' are parked beside them (`Agent.conversations.parked`). A turn
  for another conversation swaps them (`conversations::swap`) in one registry
  write, by the agent's own worker before anything reads the session. So
  resume, crossover, take over, tidy, the context meter and what outside text
  a conversation read (`exposure`, kept per session) all work per conversation
  without knowing there are several. An engine switch clears every parked
  session and marks it for a recap of its own chat; a model change clears
  every parked reading.
- **One turn at a time per agent**, as before. Engines would run two sessions
  at once, but the agent wouldn't stay one agent: its home and CLAUDE.md (both
  turns writing memory), its open project copy, its turn mark and inbox, its
  slot in the approval broker and a take-over are all the agent's, not a
  conversation's. What arrives for another conversation waits in the queue
  (`Inbound.conversation`), is never batched with what was said in a different
  one (`runner::same_place_prefix`, the same rule rooms use), and runs in its
  own conversation's session when its turn comes. An interruption's note is
  told only to the next turn in the same conversation (`interrupted_in`).
- **Where a line goes.** The user's message goes where they sent it (the
  conversation on screen; `agents_send` / `agents.send` `conversation`; none
  named, `current`). Anything the turn or the app records goes to the loaded
  conversation, which is the turn's while one runs. Another agent's answer
  goes back to the conversation that asked (`note_asked` / `asked_in`), kept
  in the asker's `conversations.json` (`asked`: helper → the conversation
  that last asked it, at most `MAX_ASKED` = 64, oldest forgotten first), so
  an answer that lands after a restart still goes back where it was asked;
  one with nothing kept goes where the asker's engine is. A routine runs in
  the conversation it was set up in (`note_routine`: the turn's when the
  agent set it up, else where the user is; one made before conversations,
  the first's), its firing line and its turn alike. The user can move it
  (`agents_conversation_routine` / `agents.conversationRoutine`,
  `move_routine`): it runs in the new one from its next firing.
- **Safety is per conversation, because it is per turn.** Approvals, sealed
  outside text and take over are unchanged: a card is raised by a turn and
  stamped with its conversation, and a typed "yes" only answers a card in the
  conversation it was typed in (`cards_in`), never one in another. Take over
  drives the conversation on screen (`agents_take_over` `conversation`, loaded
  under the claim, while no turn can start). A recap (an engine switch, a
  vanished session, carrying on with or back from the other engine) is read
  from that conversation's lines only (`runner::recap_log`).
- **New conversation** replaces Start fresh (`agents_conversation_new`, and
  `agents_start_fresh` / `agents.startFresh` now do the same, so an older
  phone's Start fresh makes one): nothing is reset and nothing waits on a turn
  in progress, which stays in its own conversation. Its first message starts
  a new session with the agent's instructions and memory and no recap. When
  the conversation the user is in has nothing in it yet, that one is it. The
  context tidy's own fallback (`tidy`) still starts the loaded conversation
  fresh in place, with its "Started fresh · memory kept" divider.
- **Desk.** The chat header has a compact switcher beside the agent's name
  (`ConversationSwitcher`): the conversation on screen (just an icon while
  there is only one), an amber dot when another one has a card waiting, and a
  menu with a search, New conversation, the recent ones newest first (a check
  on the one on screen, "Needs your OK", "Working", or how long ago) and
  Rename this conversation. ⌘K has "New conversation with <agent>" and "Rename
  this conversation…"; the … menu's New conversation says how full this one
  is. The sidebar stays one row per agent. A conversation's chat is kept in
  the store under `conversationKey(agent, id)`; `messages[agentId]` stays every
  line, because What's in flight, the sidebar and the request bars read the
  agent's cards there. A reply streaming in another conversation isn't drawn
  in this one; its working line says "in another conversation". A search hit
  carries its conversation (`SearchHit.conversation`, absent for a room's
  line): opening it opens that conversation, then scrolls to the line and
  flashes it, as a hit in the one on screen does. The routines popover says
  under each routine which conversation it runs in, once there are several
  ("In “Launch plan”", `routineConversationLine`; the editor says it too),
  and the row's menu has "Run it in" with the six most recent others
  (`routineMoveChoices`).
- **Phone.** See docs/mobile.md, "Conversations".

## Rewind, fork and edit (`src-tauri/src/agents/rewind.rs`)

Answers: **can I get out of a wrong turn without losing the work?** On any
of the user's own messages (desk: the hover actions' … menu, a right-click on
the message (Copy and Remember this first, as it stands in for the webview's
menu; `GoBackContextMenu`), ⌘K for the last one, and ⌘K "Go back to an
earlier message…", a picker of the last 12 with the three actions on each
(`GoBackPicker`), which the conversation header's … menu also opens, since a
wrong turn is looked for there rather than on a hover of your own message;
phone: long-press): **Edit and resend** puts it back in the
composer under "Editing your message"; sending goes back to just before it,
then sends the new words there. **Fork from here** makes a new conversation
(titled "Fork of …", which the user is then in) whose history is everything
before that message; the original stays exactly as it was. **Rewind to here**
carries the same conversation on from just before it.

- **Nothing is deleted.** `messages.jsonl` is never rewritten. A rewind is
  kept in `conversations.json` (`Conversation::rewinds`: the message it went
  back before and the ids it folded); the chat shows those lines under one
  "Rewound · N messages" line that opens them (`foldRewound`, shared by desk
  and phone). Opened, they read as past on both: one band with a rule down
  its left from that line to "End of what was rewound", the lines muted (the
  desk keeps one fold open at a time, `openOneFold`). A recap leaves them out (`runner::recap_log`). A fork lists
  the ids it was made with (`inherited`): `store::conversation_page` reads
  them from the one log like its own lines, so nothing is copied and a fork
  of a fork carries the whole history. Each ends on one quiet line saying
  what happened and that files it changed and anything it sent since aren't
  undone.
- **Where the engine picks up.** At the start of every turn the app notes
  where its conversation stood (`turn_points.jsonl`, at most 400 kept): on
  Claude Code the session and its last main-chain entry
  (`transcript::claude_leaf`); on Codex's app-server the thread and the last
  turn the app saw in it (`codex_turns.json`, from `turn/start`); a new
  session handed nothing (blank); or anything else (a recap, `codex exec`,
  OpenCode). Going back to before a message is that point exactly: Claude
  Code starts a new session with `--resume <s> --resume-session-at <entry>
  --fork-session` (hidden flags, verified on 2.1.322: the new session knows
  only what came before, and the original transcript is untouched); Codex
  starts its turn with `thread/fork` and `lastTurnId` (inclusive, schema of
  0.166) in place of `thread/start`; a blank point starts blank; and the
  rest start a new session handed a recap of what is left of the chat
  (`rewind::RECAP_HEADER`), which the line says. That covers OpenCode, the
  exec fallback and a message batched behind another in one turn. If the
  engine refuses the fork before starting a session (a Claude Code update
  that drops the hidden flag, a Codex that won't fork the thread), the turn
  runs again from a recap with the same line (`rewind::fell_back`), so an
  engine update never breaks going back. The branch waits in
  `branches.json` until the conversation has a session again.
- **Never mid-turn.** Rewind and Edit are refused while the agent has a turn
  running or the user is driving its session; Fork is allowed (it changes
  nothing in the running conversation).
- **Outside text stays marked.** A fork of a session that had read outside
  content marks the new one too (`rewind::carries_outside`, `exposure`).
- **What isn't undone** is said in the confirm and the line: files the agent
  changed and anything it sent. A project-bound agent's copy keeps its
  changes; the confirm points at its changes card's Discard.
- **Going back in the code too** (`agents/rewind_code.rs`, desk only). The
  Rewind confirm and the Edit bar offer **Also undo the code changes since
  then**, unticked, with a line saying what goes back ("Its copy of
  acme-site goes back to how it was before this message (2 saved changes).
  What's undone is kept in git, not deleted. Anything it sent isn't
  undone."). Ticked, the line in the chat says so in place of "Files it
  changed… aren't undone". Where it comes from: at the start of every turn
  in a copy (before any attempt, not again on a pick-up) the app notes the
  copy's commit with the turn's messages and conversation
  (`code_points.jsonl`, at most 400), and only when that commit *is* the
  copy: on its own branch, nothing in progress, and the working tree's
  snapshot (the change card's) the same tree. A turn that started with
  unsaved work notes no commit; turns from before this build noted nothing;
  a commit is never guessed by time. It is offered
  (`agents_conversation_code_offer`) only for the turn whose batch starts
  with that message (as `rewind::plan`), in the copy it was noted in (still
  the conversation's open copy: not kept, discarded or remade), when no
  other conversation has worked in that copy since (they share it), and
  when something changed since. Restoring (`restore`, under the project's
  lock, refused while a turn runs or the user drives the agent, like Keep
  and Discard) checks again that the copy is still a worktree locked as this
  agent's, on its own branch, with no merge or rebase in progress and the
  noted commit still in its history; then commits what's unsaved (the turn's
  end commit: secrets and big files stay out), keeps the copy's latest
  commit under `refs/rewound/<copy id>/<ms>` (no branch list shows it), and
  resets the copy's branch to the noted commit. Files git never had stay as
  they are, and the line names them. Discard removes those refs with the
  copy; Keep and cleanup leave them. Any refusal changes nothing, the chat
  included: the rewind's own checks run first (`rewind::check`). Fork never
  undoes code: the conversation it leaves stays as it was, and shares the
  copy. The phone sends no `undoCode`, so its rewind keeps the code as
  before.
- Commands: `agents_conversation_rewind` (`undoCode`, optional),
  `agents_conversation_code_offer`, `agents_conversation_fork`; phone
  `agents.conversationRewind`, `agents.conversationFork`.

**Context meter.** `agents/context.rs` stores one reading per agent
(`Agent.context`: `used`, `window`, the engine's `model` id) from the engine's
own numbers: Claude Code's last `assistant` `message.usage` against the
`result` event's `modelUsage[*].contextWindow`, and Codex app-server's
`thread/tokenUsage/updated` (`last` against `modelContextWindow`, less
`reasoningOutputTokens`, which the next request doesn't carry — as Codex's own
`tokens_in_context_window` counts it; Codex's "% left" also sets aside a fixed
allowance, so it can read a point or two lower). `codex exec`
reports no window, so it gives no reading, and the UI shows nothing; nothing is
ever estimated. The editor shows "72% full · 144k of 200k tokens"; from 85% the
chat suggests starting fresh. A turn on the agent's own model replaces the
reading, or clears it when it gives none (stopped, timed out, an old Claude Code
without `modelUsage`, a `codex exec` fallback, a vanished-session retry); a
routine on another model (check-ins default to Haiku) leaves it alone, since
that model's window isn't the conversation's. A fresh start, an engine switch
or a model change clears it.

## Keeping context healthy (`src-tauri/src/agents/tidy.rs`)

*Since 16 Dec 2026 the app runs no tidy turns of its own between turns:*
the engine compacts its own conversation, with the every-turn settings below,
which stay. The "between turns" parts below are how it worked.

Two layers. **Every turn** has the engine's own compaction on
and tuned, so nothing in the user's config can leave an agent to run into
the wall mid-task. **Between turns** the app tidies a conversation that has
grown past 70% of its window or 200k tokens, whichever comes first, at a
moment nothing else needs the agent.

*Every turn.* Claude Code gets `--settings '{"autoCompactEnabled":true}'`
(command-line settings outrank the user's files), `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=85`
(it can only lower the threshold), and this app's own `DISABLE_AUTO_COMPACT`
/ `DISABLE_COMPACT` are removed from the turn's environment. Codex gets
`-c compact_prompt=…` (our summary instructions) and, once a reading has
named the model's window, `-c model_auto_compact_token_limit=<85% of it>`;
on its first turn, Codex's own default threshold. These also reach a
take-over (its command line is the turn's).

*Between turns* (`runner::maybe_tidy`). After a turn that **finished**, with
nothing queued, no card waiting on the user, not taken over and not a turn
answering outside text (it can't write its memory), when the
reading is ≥ 70% of the window or ≥ 200k tokens (`tidy::TIDY_PERCENT`,
`tidy::TIDY_TOKENS`): two quiet turns in the same conversation, whose words never
reach the chat (`tidy::QuietTurn`; no drafts, no bubbles, no vanished-session
retry, no "Interrupted" note). A bound agent with no copy open tidies in its
own home, its project left out and only read (`project::layout`), never in
the user's folder. It used to be skipped instead, and since a copy that
changed nothing is dropped after its turn, bound agents were never tidied
and grew to 400-800k tokens (21 Nov):

1. **Memory first.** An app-owned prompt (`tidy::memory_prompt`) asks the
   agent to update `## Memory` in its CLAUDE.md with durable facts, and to
   keep exactly one `In progress:` line (task, where it stands, open asks,
   files, branches, links) while work is unfinished, replacing any earlier one.
2. **Compact**, with `tidy::KEEP` as the instructions (the task in progress,
   decisions, open asks, every file/branch/PR/URL/project touched, and the
   memory pointer): `/compact <KEEP>` as a `--print --resume` prompt on Claude
   Code; `thread/compact/start` on Codex's app-server, which ends on its
   `contextCompaction` item. The reading is cleared (the engine reports the
   next one).
3. **Fallback.** On `codex exec` (no way to compact a thread), or when the
   engine didn't report a compaction, the next message starts a fresh
   conversation instead, through the same checks as Start fresh, with memory
   (step 1) as the hand-off.

Either way the chat gets one quiet line, "Tidied this conversation's memory —
nothing lost" (a divider when it started fresh). Anything sent meanwhile
waits like any message during a turn; a tidy gives way to it between its two
steps, and Stop stops it. Its tokens are the agent's, never a routine's.

*One briefing (16 Dec 2026).* Every agent, the Chief included, now gets one
short briefing (`prompts::system_prompt`, `prompts::BRIEF`): who it is, how
the chat works, to keep its own task list and use its own sub-agents, to ask
a teammate with `message_agent` (which waits), to finish in the turn and
check before "done", the wall's cards, access and credentials, handing work
over, then its engine's facts, its memory (or its project's), where projects
go, its independence section, declined apps, and the skills
its engine doesn't read itself. The Chief's section, team list,
first-run guide line and one usage line go on top. Gone for every agent: the
long "Do it, don't ask" / work / plan / links / usage / team sections, the
roster ("The team now"), the task-list briefing and the Chief's board, and
`policy::prompt_section`. Measured (`runner/prompt_budget_tests.rs`, no team
yet): an ordinary agent 3,524 characters (from about 13,500), on Codex 4,089
(from about 14,100), the Chief 7,109 (from about 17,200); budgets 3,700 /
4,300 / 7,500. The history below is kept for what it says about why. There is no separate "plain" agent any
more: ⌘K "New plain agent", the Plain tag, the create command's `plain`
input and `Agent::plain()` are gone, and an agent marked plain on disk
(`extra.plain`, kept and ignored; the phone protocol's optional `plain` is
ignored too) is an ordinary agent on the team.

*The system prompt (until 16 Dec 2026)* told every agent the same, in one paragraph: what is
sure to carry over, drop `In progress:` when done, put big output (logs,
command output, page dumps, data) in a file and read back only what's
needed, and what any summary keeps. It is held to a budget
(`runner/prompt_budget_tests.rs`): a plain agent's app-owned prompt is 12,054
characters, a Codex agent's 12,619, the Chief's 16,003 before its team list
(budgets 12,500 / 13,100 / 16,600). The agents' browser in "Getting access"
took them to 12,697 / 13,262 / 16,646 after trims elsewhere (the repeated
"don't mention servers or ports", the password paragraph the Secrets section
already says), and the budgets to 12,800 / 13,400 / 16,800, then 13,100 / 13,700 / 17,100 for running projects from chat, and 13,250 / 13,850 / 17,250 for remembered permissions and reading artifacts. Blocks' one line ("Show, don't describe", `show`) took the budgets to 13,500 / 14,100 / 17,500. Grok, the team-wide search and the Chief's tone rules went in within those budgets (13,209 / 13,794 / 17,246) by trimming the rooms, import and agent-editing bullets, "Look before you scale" and a dev-server line. The bulk-work cleanup line (`disk`) went in within them too (13,211 / 13,796 / 17,248), by trimming "Showing your work" and the plumbing example. The Chief's draft-first line ("Asked to make one? Draft it in one reply ending “Make it?”") went in within the Chief’s (17,245 of 17,250) by trimming its delegate, `project` and `read_agent` bullets: live on Haiku, the tool description alone didn't hold against "do it, don't ask", and a first message asking for an agent was built at once. A review of the Chief as a whole (2026-11-10, live on Claude Code with `agents_fake real-chief`) folded its two create-agent bullets into one (standing or recurring work gets an agent that owns it, drafted once with its routines ending “Make it?”, its first run started on yes), replaced "No tables unless asked", which contradicted `show`, said that a `show`'s text and a result card are the reply and aren't repeated, and gave the user's word for a limit coming back ("refill"): 13,477 / 14,062 / 17,175, within the same budgets. The Chief's default instructions lost the up-front "I'll ask before searching the web" (false at Steady, where searches run without a card) and the draft-first sentence the prompt already has (3,712 → 2,820 characters). Measured with Claude Code (Haiku 5.5,
`--append-system-prompt-file`, input tokens over a bare run): on the base
this work started from, 3,347 tokens before and 3,269 after for a plain agent
(4,583 → 4,505 for the Chief), while gaining the paragraph above; with
"Showing your work" and "Plumbing stays out of the chat", added on the
foundation meanwhile, 3,827 (Chief 5,063). Trimmed: the logins rules' repeat
of the secrets rules, the Chrome profiles sentence, the team brief, and a
duplicate push rule; "Ship Studio" in two engine lines became "the app".

**Observed vs assumed** (docs fetched 2026-11-05; Claude Code 2.1.318 and
Codex 0.166 on this Mac):

- Observed: `/compact <instructions>` as the prompt of `claude --print
  --resume` compacts (a `system/status` "compacting", then
  `system/compact_boundary` with `compact_metadata.trigger: "manual"`,
  `pre_tokens` 29,470 → `post_tokens` 9,602, and a `result` with no
  `assistant` event); the summary kept the fictional project and its open
  ask. `--settings` with `autoCompactEnabled` is accepted.
- Observed (`claude --help`): `--system-prompt-snapshot` is on by default
  (since 2.1.267): the system prompt (ours included) is recorded on a
  conversation's first request and reused verbatim on every resume **until
  it is compacted**. So a changed level, declined app, saved skill, the
  Chief's team or (for a bound agent) memory reached an old conversation only
  after a compaction or a fresh start. Every turn now passes
  `--system-prompt-snapshot off` (`claude::args`), so the prompt is read
  fresh and a change arrives on the next turn, as Codex's does
  (`codex_app::refresh_briefing`). Our prompt is the same from turn to turn
  unless one of those changed, so the cache still holds; a change costs one
  rewrite of the conversation's cache. Checked on 2.1.352: with the snapshot
  on, a resumed session answered from its first prompt; with it off, from the
  new one.
- Documented ([context-window](https://code.claude.com/docs/en/context-window.md),
  [memory](https://code.claude.com/docs/en/memory.md)): after compaction the
  system prompt still applies and the project-root CLAUDE.md is re-read from
  disk (an unbound agent's home is its cwd). `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`,
  `DISABLE_AUTO_COMPACT`, `DISABLE_COMPACT`
  ([env-vars](https://code.claude.com/docs/en/env-vars.md));
  `autoCompactEnabled` is a settings.json key
  ([settings-reference](https://code.claude.com/docs/en/settings-reference.md));
  native-1M models auto-compact at about 967K by default
  ([model-config](https://code.claude.com/docs/en/model-config.md)); a
  PreCompact hook can block but not add instructions, and SessionStart
  `compact` re-injects context ([hooks](https://code.claude.com/docs/en/hooks.md)).
  We add no hooks: the user's own still run, and one that blocks compaction
  would block ours (the tidy then starts fresh).
- Assumed: that Claude Code's *automatic* compaction reads our system prompt's
  "any summary keeps…" line (the system prompt applies, but the summariser's
  own prompt isn't documented); that auto-compaction runs in `--print` as
  interactively (docs imply it, not observed: no agent has come near it).
- Codex, from 0.166's own schema (`codex app-server generate-json-schema`):
  `thread/compact/start {threadId}`, a `contextCompaction` thread item, the
  deprecated `thread/compacted` notification, and config keys
  `compact_prompt`, `model_auto_compact_token_limit` and its `_scope`. **Not
  observed live** (no Codex account on this Mac): the order of notifications
  after `thread/compact/start`, whether `compact_prompt` applies when OpenAI
  compacts remotely, and Codex's default threshold when no limit is set.
  A compaction that never reports ends with the turn and falls back to a fresh
  start.
- Real readings on this Mac (read-only, 2026-11-05): fifteen Claude agents on
  Opus 5.5 with 1M windows, 3–9% full. At 70% of 1M a conversation would be
  ~700k tokens re-read on every resume, which is why the 200k cap tidies
  first on large windows.

**Process trees.** Each turn's `claude` leads its own process group
(`agents::procs`). Stop, interrupt, the timeout and quitting walk its process
tree first (a backgrounded child that called `setsid` has left the group but
is still a descendant), then signal the group and every descendant: SIGTERM,
then SIGKILL after 1.5s. A dev server or watcher its Bash tool started dies
with it. Once `claude` closes its output, its exit and stderr are waited on
for at most 10s; once its result is in, for a few seconds, then whatever it
left running in the background is stopped too.

**Slots.** One turn per 2 GB of RAM may run at once, never fewer than 3 or
more than 16 (`agents/capacity.rs`; 16 on a 32 GB Mac, 4 on an 8 GB one). An
agent past that shows "Waiting for a free slot (N agents already working)"
with the real N, can be stopped while it waits, and picks up whatever else
arrived meanwhile when its slot frees. On a machine with 12 GB or less, a
turn also waits while the kernel's free-memory figure is under 1 GB and
another turn is running ("Waiting for free memory (1 agent already
working)"); a lone turn always runs.

**Quitting mid-turn.** A turn writes `<home>/turn.json` (pid, session, and
for a bound agent the project snapshot taken before it) while it runs. On
quit, `RunEvent::Exit` calls `runner::shutdown_sync`, which stops every
turn's process tree and leaves the marks in place. A crash or force quit runs
no cleanup at all, so at launch `runner::recover_after_restart` also stops a
leftover process (if its command line still names the session), removes the
mark, records the turn's change card if it changed the project, and picks
the turn up (see "Durable turns" below). The
messages queued behind it (`inbox.json`) are then sent once, after a note
naming them. What the last run
left is noted synchronously at launch (`runner::prepare_recovery`, before
anything can start a turn): those messages go back on the queue (and stay on
disk), and those agents' turns wait until recovery has dealt with them, so a
turn started in this run is never mistaken for a leftover and nothing is
sent twice. The mark is written *before* a batch leaves the queue, so there
is no moment a quit leaves neither. An update's restart waits for working
agents ("After agents finish"; click again to restart now).

**Durable turns.** A restart, a crash or the engine dying never wipes out a
turn. The mark (written by rename, redacted, under one lock) holds what a
pick-up needs: the messages the turn took (`took`, so the same people are
answered and a sealed "When…" turn stays sealed), the engine conversation
(`session_id`: Claude Code's id from spawn, a new Codex thread's once it
says), how many pick-ups it had (`resumes`), whether the user pressed Stop
(`stopped`), and its progress, saved at most once a second while it changes
(`progress`: the reply streaming now and the timeline so far; finished
replies are already in the log). At launch `runner::plan_recovery` keeps the
streamed reply under its draft's id (cut off), and then either:
- **picks it up**: a quiet "Picked up after the app restarted" line (the
  timeline hangs under it) and a turn queued first that resumes the same
  session, told only to carry on and not redo finished steps
  (`prompts::carry_on`); or
- **leaves it for you**: an error line tagged `failure: interrupted` with
  **Continue** (desk and phone), which sends "Continue" in the same
  conversation. Never Retry: sending the request again could do it twice.

It is left for you when it
answered in a room, when it already had its one pick-up (`MAX_RESUMES`), or
when its conversation isn't on disk in any of the engine's account folders
(`wallet::session_on_disk`) or the agent has moved to another since: a pick-up
never starts blank. A turn the user stopped as the app went ends on
"Stopped". The same holds while the app runs: an engine whose process ends
mid-turn, in a session it confirmed, for no reason that needs the user
(`runner::died_mid_turn`), is picked up once in place ("Picked up after
Claude Code stopped unexpectedly", same timeline, no fresh-session retry);
dying again ends on the interrupted line. A pick-up that finds its session
gone ends there too, rather than retrying fresh.

**A clean quit doesn't use up the pick-up.** `runner::shutdown_sync` marks
every running turn `quit` before stopping it (an update, a relaunch, ⌘Q), and
such a turn is picked up after each launch up to `MAX_QUIT_RESUMES` (4); a
crash or a dying engine still gets one, since it may be the turn's own doing.
And a turn that took its messages but whose engine never started (no pid, no
conversation, no progress: the app quit while it was getting ready, e.g. a
bound agent's copy being made) has its messages sent again as they were,
with the usual "Sent the message still waiting…" line, instead of "couldn't
find this agent's conversation" (`mark::never_spawned`; after a crash it is
still left for Continue). Observed: ten "couldn't find" lines and six
cap-hit "Continue"s in a week, each waiting on a typed "Continue".

**The engine's own errors are not answers.** Claude Code writes an API
error into the conversation as an assistant message of its own (model
`<synthetic>`, "API Error: …"), sometimes mid-turn and then carries on (2.1.351
drops an image the API refused and asks again). That is never an agent bubble
(`stream::engine_error`, `Step::EngineError`): it is a failed step in "What it
did" in the app's words (`failure::engine_error_step`). When it was all the
turn said, the turn failed: if the engine finished, no tool was called and the
error is one a second try gets past (an image it took out, overloaded, a 5xx,
the network; never the usage limit, a sign-in, a 429 or a conversation too
long: `failure::retry_once`), the same message is sent once more in the same
conversation with one line saying so (`engine_retry_due`; the retry runs with
`retry_fresh` false, so never twice). Otherwise, or when the retry fails too,
the error line says it in the app's words and to send it again. Observed 17
Dec 2026: seven raw "API Error: an image … could not be processed" bubbles in
one turn that otherwise finished. Their cause was ours: the masked copy of the
transcript (`transcript::mask`) had written `*` over a key-shaped run inside an
image's base64, and that copy was put back for a new working folder. Base64
media (`"data"`, `"base64"`, `;base64,`) is never masked now, and on a tie the
engine's own copy is put back, not the masked one. Codex and OpenCode report
their errors as `turn.failed` / JSON-RPC errors (`Step::Failed`), never as
reply text, so they had no such hole.

**Nothing goes silent.** A worker that panics mid-turn resets the agent
(idle, slot freed, an error line saying the turn didn't finish) instead of
leaving it "working" forever. The panic is caught (`catch_unwind`) and
handled as a failed turn; a guard that fires while unwinding only resets
in-memory state, so a second panic in that handling ends one task, never the
app. Word to delegators keeps the dead turn's hop (and the 6-hop cap), and a
worker that died before taking anything tells the agents whose requests it
dropped. Recovery at launch can't hold turns forever either: each agent is
bounded (45 s), the whole pass too (150 s), a panic in one is caught, and the
gate opens however recovery ends; the worktree sweep runs after the agents.
A turn the app closed on before it took its messages (its mark names them,
and they were still in the inbox) is reported as sent again, never also as
"didn't finish · Retry"; and the "sent again" note names only what is still
queued, not messages a Stop dropped meanwhile. Stop, and the 3-hour limit, tell any agent
that delegated the turn "{name} couldn't finish: …", and a Stop tells each
agent whose request was still queued that it was stopped before it started.
A scheduled run is settled by its ticket id (it rides on the queued wake and
carries over an interrupt); stopped, or dropped by a Stop, it is recorded as
failed ("Stopped"), never as a success or left "Running". The status says
"Needs your OK" until every open card of the turn is answered (a count per
agent, per turn). A chat's newest page (desk and phone) reaches back to the
oldest card still waiting in that conversation (`store::oldest_open_card`),
so a card a row counts is always in the chat, and opening an agent that
needs you lands on its newest open card, switching to the conversation it
was asked in (`cardToOpen`). An answer an agent sends with `message_agent`
goes to the conversation that asked, like one from its final words
(`mcp::received_line`, `conversations::asked_in`). Deleting an agent stops it, closes its queue (anything sent to it
meanwhile is refused and its sender told), and waits up to 3 s for its
turn to end; a write for an agent no longer registered is refused, so its
folder never comes back.

**When a Claude Code turn is over** (`agents/turn_end.rs`). `claude --print`
can send more than one `result` in a turn: resumed, it first answers what was
queued in the conversation (a "your background helpers were stopped"
notification) and then the user's message; with helpers it started (the Agent
tool runs them in the background by default) still out, it stays up and each
one that reports back starts another round with its own `result`. So a
`result` ends the turn only if nothing follows it for 15 s (an exit ends it at
once): its model streaming, a tool call or a tool's result reopens the turn
until the next `result`. While a helper it launched hasn't reported back, a
finished reply waits for it (up to 30 min of quiet; the working line says
"Waiting for the 2 helpers it started to report back") rather than stopping
the tree under it. A new message or Stop after the reply was complete just
ends that wait, and the next turn isn't told it was interrupted. Observed
2026-11-08 (Claude Code 2.1.319): the old rule (the first `result`, then 3 s
of streamed output to prove otherwise) cut three turns in a row mid-tool-call,
killed the helpers each had just started and said nothing, and each next turn
opened on another "helpers stopped" notification. A finished turn that
recorded no reply and showed no card, question or error ends on "Finished
without a reply…", with its timeline under it; helpers that stopped with a
turn (finished, stopped or interrupted) are named in a line. A resume whose
conversation is gone, retried fresh with a recap, says so.

**Damaged files and newer builds.** `agents.json` is written atomically and
again as `agents.json.bak`. It is read and written losslessly: fields this
build doesn't know (on an agent, a check-in, a rule), unknown top-level keys,
and whole entries it can't read (a newer build's) are kept and written back
untouched, so running an older build never deletes what a newer one saved.
Only a file that isn't JSON counts as damage: the backup is loaded and written
back, and the damaged file is kept as `agents.json.corrupt-<ms>`. With no
readable backup the list is rebuilt from the agents' folders
(`store_rebuild.rs`: each folder's `# Name` heading and role; the Chief is
the one with the Chief's role or name), the damaged file copied aside first,
no folder changed, and the Chief's chat says how many came back and that
engine, routines, project and logins start at defaults. Where the default is
the wider side it doesn't: every rebuilt agent starts with its browser off and
since a folder is anyone's to write and a browser the user took away must
not come back on its own (the old admin switch is still written off, unread). What the
user narrowed that lives only in the list comes back from
`<home>/.agent-limits.json` (0600, `store_limits.rs`), rewritten on the
registry write that changes it: apps kept from the agent, muted, browser off,
admin off, and a Runs on pin (only when it rebuilt on that pin's engine). The
file can only narrow: each field restores only its narrow side, and a file that
isn't one is ignored whole. Independence lives in the policy file and isn't
rebuilt; routines (and their paused state) don't come back at all. With no folder to go
on either it is an error, never an empty list that would be saved over it.
The app's other saved files in the agents folder (wallet, Slack, connections,
import choice, declined apps, team set-up, login waiters, browser settings…)
are read through `survive::read_kept`: a damaged one is set aside as
`<name>.corrupt-<ms>` and named in the Chief's chat. A chat line of a kind this build doesn't know is skipped on read and stays
on disk, since the log is append-only. A torn last line in
`messages.jsonl` is skipped on read, and the next append starts a new line
instead of fusing into it. Opening a chat and paging back through it
(`agents_messages` with `before`/`through`) read the log from its end, only as
far back as the page needs, and apply `approvals.jsonl` to the page read
(`store::page_back`, a room's thread too). Lines newer than `before` are only
scanned for its `"id"`, never parsed, so a page far back costs its own lines
plus a byte scan, not a parse of everything after it. On the desk a chat
mounts its newest 150 rows and more as you scroll up; back at the newest line
for 2 s, the rows mounted on the way up are let go again (they stay loaded).
A row whose element is unchanged keeps its guarded element
(`useGuardedRows`), so a new line re-renders only itself, not every row's
boundary. The phone merges a page in one pass (`upsertAll`). Measured with
`scripts/perf-agents.mjs --lines 5000` and `qa:web --phases perf`. A log that can't be written: the user's own send
fails with the reason; a reply mid-turn is still shown, with one error line
(at most a minute) saying it won't survive a restart.

## What it did (`src-tauri/src/agents/work.rs`)

Under the last thing a turn says (its reply, its error, or "Stopped"; never
a note someone else wrote into the chat, and never a "started fresh"
divider), one quiet line: "Worked 6 min · 23 steps · edited 2 files". On
the desk it opens the activity panel beside the chat on that turn (below,
"The activity panel"); on the phone it opens the activity sheet, as the row
above the composer does (docs/mobile.md). The steps are in
order, each with its time into the turn and any screenshot it produced. Every step is something observed: a tool call in the
engine's own output (Claude Code's `tool_use`, a Codex item; a call reported
twice is one step), an approval card, a preview screenshot. A turn with no
steps has no line.

- **What it said on the way is in the steps, not the chat**
  (`companion-protocol/src/chatter.ts`, `turnChatter`; desk and phone: the
  phone applies it through `turnLines.ts`'s `turnSideLines`, which also holds
  the rule for lines sent to teammates mid-turn, with tests). A
  display grouping over the stored log, which is unchanged. The rule: a
  turn's answer is what the agent wrote after its last step; a plain line
  of its words written at or before a later step ("Let me check the
  footer…") is drawn among the steps at its moment instead of as a bubble.
  Never moved: anything that isn't a short remark (a draft, a list, a
  table, code, more than one paragraph or 240 characters: a later line may
  say "it's above"), a question, a wait on the user, a card, a result, blocks,
  files, local links, a fix, a line cut off by Stop, room and peer lines,
  the line the timeline is under, a line the chat was asked to jump to. A
  finished turn that wrote nothing after its last step keeps its newest
  line as its answer; a turn whose last step time isn't known (an older
  Mac's page: `lastStepAt`, sent beside `stepsOmitted`) moves nothing.
  While a turn runs, a line moves once another step (or the running call)
  follows it; it is read in the activity panel, not under the row. The
  phone still shows every line as a bubble. This reverses "Progress lines stay in the
  chat" below for the desk: the lines are still the user's news, now on
  the working line instead of as a bubble each (Julian, 2026-12-17: "I also
  don't want to have it just send a bazillion messages").
- **Waiting on a teammate** (`message_agent`, call-and-wait through
  `runner/switchboard.rs`). The call and its step carry the teammate's id
  (`agentId` on `LiveCall` and `WorkStep`, resolved as the call itself
  resolves it), and the call counts as a wait, so it never reads "Still
  working". While it is open and the teammate is working, the asker's
  working line speaks for the teammate from its own live turn in the store:
  "Native App: Running the tests · 6 steps · 1m 49s". Opened, the
  teammate's steps so far sit one column in under "Messaging Native App",
  whose words open the teammate's chat (its steps open while it works).
  After the call returns, or the window lapses, the "Messaged …" step keeps
  that link. Desk only.
- **Outcomes are observed**: a call is a request, so each step is matched to
  what came back by id (Claude Code's `tool_result` by `tool_use_id`, with
  `is_error` and the permission decision beside it; a Codex item's
  completion and its `status`). Declined reads "Asked to run rm — you
  declined", failed reads "Tried to edit App.tsx", and both are drawn
  quieter (`outcome` on the step). An approval step says the answer: "You
  allowed: Run a command" / "You declined: …". "Edited n files" counts only
  edits that came back successful.
- **Words, safe by construction**: `work::describe_tool` is the one table.
  A command goes through `agents::describe`, which reads the shell (quotes,
  redirections, here-documents, `&&`, pipes, loops, `bash -c`, wrappers)
  and names what the line is for in plain words: "Running the Cypress
  tests", "Looking up PR #248 on GitHub", "Getting the latest changes",
  "Installing packages", "Reading 3 files", "Fetching localhost:3268",
  "Looking up a PR on GitHub, 3 times". The only argument values it ever
  shows are safe and telling: a PR or issue number, a web host (a local
  one with its port), a script or file's own name, a count. Anything
  unknown falls back to the program's name ("Running ffmpeg"), never raw
  shell; `describe_tests.rs` holds the table. A line's headline is its
  weightiest command (tests, then deploys and builds, installs, what goes
  out to others, then the rest). A web page only
  its host ("Browsed acme.com"), a file only its name, someone else's MCP
  tool a verb and the service ("Searched Google Drive", "Sent from Gmail",
  "Worked in Chrome"), our own tools past-tense words ("Shared a file").
  The engine's bookkeeping (ToolSearch, Skill, BashOutput, plan-mode
  switches) is no step at all; an unknown built-in is "Used a tool". The
  working line uses the present tense ("Running npm test").
- **Then scrubbed, then clipped**: Keychain redaction, then `work::scrub`
  (blanks secret-named variables, flags and headers, `-p…`/`-a`, query and
  JSON fields such as `sig=` and `"password":`, bearer values, URL user
  info, key- and base64-shaped strings), and only then the 100-character
  limit, so a cut never leaves part of a token.
- **Screenshots** attach to the screenshot call that took them: the oldest
  one still running for that project. A screenshot no call explains (it
  came with a session's reply) is a step of its own.
- **Live**: while the turn runs, the status carries `work` (the newest 12
  steps and the counts; no file names) plus `doing`, the running call's
  working-line words. On the desk the working line (`AgentWorkingIndicator`)
  is one bordered row, the last in the chat and pinned just above the
  composer when the reader scrolls up (`position: sticky`; it scrolls with
  the chat while a hint or the live browser card hangs under it): the agent
  as a key (`AgentKey`, clicking down and up while it's live), what it's
  doing in body text with a soft shimmer, muted "5 steps · 6m 2s" (the
  turn's time), and "View ›". The whole row is one button. Stop this step,
  Check on it and Stop sit outside it at the right end; hints, what a check
  found and the live browser card sit under it. Nothing opens inside the
  chat. When the turn ends the row gives way to "› Worked 6 min · 5 steps"
  under the reply. Taking over a browser tab the agent drives is not built.
- **The activity panel** (`AgentActivity.tsx`; desk only). The row, the
  "Worked …" line under a reply and ⌘K "Show what it's doing"
  (`agents.showActivity`, offered while the open chat's turn runs) all open
  one panel in the chat's dock, right of the chat (not a modal; under 860px
  of dock it lies over the chat's right side). One turn at a time, named by
  agent id and the turn's start. Header: the agent's key and name and "Working
  · 3m 1s" or "Finished · 26s · 4 steps" (state and time only), the ⋯ with Open project, the
  chat's own Stop while that turn runs (not in a room), and close. Body: the
  same step list as before (`StepList`: labels, outcomes, its remarks at
  their moment, a teammate's steps nested under the ask, screenshots, a kept
  step's exact command), newest at the bottom, following the bottom unless
  the reader scrolls up (`useFollowBottom`). A live turn is read from the
  agent's status in the store, a finished one from the work kept under its
  reply (`useTurnSteps`): no new stream, no protocol change. It stays open
  when the turn ends and finds the finished turn by its start among the
  chat's lines; until that line arrives it keeps the last steps it saw.
  Opening it by hand moves focus into it, Esc there closes it and puts focus back
  on what opened it; the same control again closes it; another conversation
  or agent closes it. The inline unfold on the desk (`useLiveWork`, the
  remembered-open map) was removed: one way in.
- **It opens by itself** (`useActivityPanel`'s `auto`, `useFitsBeside`,
  `autoTurn`; the owner: "this should show up automatically when the agent
  is working"). When the chat shown has a turn running with at least one
  step, the panel opens on it, marked `auto`: it takes no focus (the
  message box keeps the cursor), so Esc closes it only once the user is in
  it; ✕ and the row always do. Rules, each tested
  (`AgentActivityAuto.test.tsx`):
  - Only where it fits beside the chat: the dock is measured
    (`ACTIVITY_DOCK_MIN`, the CSS container query's 860px). Narrower it would
    cover the chat, so it never opens itself and the row stays the way in; a
    window narrowed under it closes a panel that opened itself.
  - It is the user's panel. Closing one that shows a running or just-run
    turn (✕, Esc, the row) writes `shipstudio.agents.activityAuto = 0`
    (`useLocalStorageFlag`; one preference, app-wide, this window's
    localStorage) and nothing opens by itself in any chat. Opening a running
    turn from the row or ⌘K writes it back on. A finished turn opened from
    "Worked …" is theirs to read: never replaced by a running one, and
    closing it changes nothing.
  - It follows the chat: another conversation or agent moves it to that
    chat's running turn, or closes it when there is none. A turn that ends
    keeps showing (as "Finished"); the next turn in that chat takes the
    panel over at its first step.
  - A turn with no step yet (thinking, answering) doesn't open it.
  - Rooms: the same, on the member that has been working longest and has a
    step (`autoTurn`).
  - The chat keeps its place: the dock's width doesn't change (the panel is
    inside it), and the chat's own bottom-following holds the last line.
  It leaves with `--motion-exit` (`ActivityDock`, `usePresence`; at once
  under Reduce Motion) and arrives with `--motion-arrive`: opacity and 8px,
  never its width, as transitions (`@starting-style` for the entry), so one
  closed and opened again mid-way turns back from where it is. Its end
  event is a nicety; `usePresence`'s timer takes it away without one.
- **Motion in the panel** (`agents-motion.css`, `usePanelSettle.ts`; the
  existing `--motion-*` tokens, no library). What the panel opens on is
  simply there. A card answered: only once the Mac said yes, its contents
  fade (`--motion-exit`, a timer of `MOTION_DURATION.exitQuick`, never an
  animation's end), then the next request's come up from 4px below in the
  same card (`--motion-change`); the card's surface and top edge don't
  move, it is `inert` while it leaves and a second press does nothing.
  Focus goes to the section's heading (the panel when nothing is left),
  only if it was in the card, never to the next Allow; a screen reader
  hears "Answered. Next: …" once. An answer that fails leaves the card as
  it was with the reason in it (`role="alert"`). A row that joins Now or
  lands in Done fades in 4px from its place (`data-arrived`, `useNewKeys`);
  what follows closes up once (`usePanelSettle`: measured offsets, one
  transform). Scrolled down, nothing glides: the first thing in view stays
  where it is. The live row above the message box has its room from the
  first frame and fades in with a 4px lift (it used to grow its height),
  so the box's edge never moves. Switching chats: the row is highlighted at
  once and the new history fades in place over `--motion-hover`. Reduce
  Motion: final state at once, no transforms, no timers. Held by
  `ActivityMotion.test.tsx`.
- **Three questions, one panel** (`AgentActivity.tsx`, `ActivityNeeds.tsx`,
  `ActivityRows.tsx`, `usePanelData.ts`, the pure model `lib/teamPanel.ts`;
  desk only). The same panel answers what needs you, what is going on now
  and what was done. A part with nothing in it is not drawn: with work
  live the team's page starts at Now, and only a page with nothing at all
  says one sentence ("Nothing needs you, and nobody is working."). One row
  shape throughout: the key, what (13px, the row's width) over whose it is
  (12px), and the time; 44px, or one 36px line in an agent's own panel where
  every row is its. Live and waiting work is primary, finished work
  secondary, muted only for times and counts. Sections sit 24px apart; the
  header starts on the list's edge and its close glyph ends on the times'
  edge. Keys are the ordinary keycap at rest; an amber dot means waiting,
  a blue one working, a red icon failed.
  - **One time language.** Now: how long it has run. Needs you: how long it
    has waited ("Waiting 11m" on the open card, the age on a row). Done:
    the clock time it ended, the whole date on hover (`fullDate`).
  - **What a turn ran on** (`RanOnRecord`): one muted line above a turn's
    steps, "Ran on Codex · work@acme.com · gpt-5" (`ranOnLine` in the
    companion protocol: the turn's own record, never the agent's settings,
    absent when nothing was recorded). It is the record; the header's ⋯ and
    the agent's name are the next turn's settings.
  - **Scope.** Beside the Chief's chat it is the team ("Team · 3 working",
    `attention.teamLine`, the sidebar's own line); beside any other agent's it is that agent only. A room
    keeps the single-turn panel above, with no Needs you (a room's requests
    are answered in the room).
  - **Needs you.** Pending cards exactly as the Needs you dialog lists them
    (`queueJobs`, held logins left out), an agent stopped on a question in
    its chat, an agent whose last turn failed, and results not yet looked
    at. What holds work up comes first (cards, questions, failures, then
    results), oldest first within each. One is open as the card, with "1 of
    5" (not said when it is the only one); two more are rows and the rest
    sit behind "Show N more" (`NEEDS_ROWS`), so Now stays in reach.
    Clicking a row opens it as the card. An open approval **is** the chat's
    own `ApprovalCard`, so its answer goes through `answerApproval` →
    `agents_answer_approval` and the answer gate, with the card's own guard
    (arm delay, no synthetic keyboard click); nothing about approvals is
    decided in the panel. With focus in the panel, A and D reach that card's
    own key handler. A result opens as its own card (below). A question or
    a failure opens with "Open chat".
  - **A result, at a glance** (`ActivityResult.tsx`, `lib/resultGlance.ts`).
    Only what the result carries: its title; its summary as plain words,
    clamped to two lines; ONE strip; a trust line. The strip is the first
    before/after pair side by side, else the first picture as a 16:10
    thumbnail with "+N" for the rest (the result's own pictures, then
    shots a Test it kept), else up to three chips for its files and links
    (a kind icon and a name) and "+N", else nothing: no placeholder. A
    picture is only ever a file in the agent's home drawn by the chat's
    `AttachmentImage`; a link is a chip whatever its address ends in, so
    the panel never loads a remote image. The picture's box is reserved
    and it fades in. The trust line is "Says it checked 2 · 1 not
    verified" (attributed, as `CHECKED_HEADING` is; what isn't verified
    carries an icon), each part a button that says its lines on hover and
    focus and opens the details. A result in a project also has one line,
    "Open preview · Open in browser" (see "Preview beside
    the chat"), only where the preview pane exists. A before and after's
    words sit under each picture, clear of the page.
  - **Its details, in place.** View details, a click anywhere on the glance, or O
    unfolds the same card (height animated, `Fold`; nothing is repeated)
    into the chat card's own body (`ResultBody`: the whole summary, the
    compare and gallery whose pictures open the chat's viewer, files and
    links with their open actions, the test report, both check lists),
    with **Back** and **Open in chat** above and **Ask for changes** beside
    **Looks good**. Back, O again or Esc returns to the glance; Esc closes
    the panel only from the glance. Ask for changes is the chat card's own
    field (`AskComposer`), sent with `agents_send` and `revises` to the
    agent that made the result, in the result's conversation; the result
    then stops waiting, as it does when asked in the chat.
  - **Results as rows.** A waiting result's row, a team Done row and an
    agent's Done turn that ended on a result carry its small picture
    (`RowThumb`: the "after" of a pair, else the first) before the time; an
    agent's Done turn is then named by the result's title.
  - **Looks good** (`agents/reviewed.rs`, `agents_result_reviewed`). A
    result waits under Needs you while it is the newest version, shared in
    the last day, not marked and not asked to change. Looks good writes the
    newest version marked into `<home>/results-reviewed.json` beside the
    append-only log; `as_shown` sets `reviewed` on the card on every read
    (additive in `companion-protocol`; the phone ignores it today). The
    command refuses a result that isn't in that chat or a version it never
    shared. It records that the user looked: it approves nothing and no
    agent is told.
  - **While the panel lists them, the chat doesn't repeat them.** With the
    panel on a page that shows Needs you (`showsNeeds`), the chat draws its
    waiting cards as the one quiet line (no "Review"), and hides the "N
    things need you" bar and the waiting row above the message box. Panel
    closed, or drilled into another agent: all three are back exactly as
    before. The Needs you dialog, the bell and the Dock badge are unchanged.
  - **One count.** The number beside "Needs you" is the panel's own list
    (it also counts results and each request). The bell and the sidebar
    count agents (`needsYouCount`). So the header says which when they
    differ (`needsNote`): "Needs you 5 … 3 agents" with the bell's own
    count from the same call, or "to review" when all that waits is
    results, which the bell doesn't count. The Team line no longer
    repeats a count.
  - **Now.** Team: one row per agent mid-turn, the Chief included, with
    what it is doing and a running timer, read from the registry (no fetch,
    no per-agent polling). A row drills into that agent's page inside the
    panel, with a back arrow and a Stop for that agent. Agent: the live step
    list above, unchanged.
  - **Done.** Team: each agent's latest finished turn today, newest first,
    a failed or stopped one marked with an icon, each with the time it ended; three rows, then "Earlier
    today". The Chief's own turns are the chat beside it and one whose
    result still waits is under Needs you, so neither is repeated. Agent:
    its earlier turns today as "Worked 41s · 3 steps" rows that unfold that
    turn's steps.
  - **Data.** The registry, plus each agent's last 60 lines read once when
    the panel opens and again only when that agent's turn ends or fails
    (`usePanelLines`).
  - **Opening by itself on the Chief's chat** (`useTeamArrivals`,
    `teamSigns`). As well as its own turn, it opens on the team's page when
    an agent starts working or something new needs the user: same rules as
    above (no focus taken, never where it would cover the chat, closed stays
    closed) and it never moves a panel the user is already reading.
  - ⌘K: "Show the team panel" on the Chief's chat, "Show what it's doing"
    elsewhere (`agents.showActivity`). "Review what needs you" is the
    existing `agents.needsYou`.
  - Not built: a "since you were away" state (the desk keeps no last-seen
    time), the next routine as a row, a result's thumbnail on its card.
- **Who is doing what** (`AgentWork.tsx`). The step running now
  (`data-current`) has a dot in `--status-running` in the icon column, bold
  primary ink, its timer and "Last activity …" under it; finished steps are
  calm. The look and the words are the phone sheet's (`mobile/src/lib/activity.ts`). A failed step has the warning icon in
  `--text-error` as well as quieter words. A step that asked a teammate has
  that teammate's key in the icon column; under the running ask the
  teammate's steps are nested behind a hairline under a header of its key,
  its name in bold and "Working · 3m 3s" / "Waiting for you"; a teammate
  asked earlier in the turn and still running is grouped the same way under
  the newest step that asked it (`useHelperGroups`, the phone's
  `helperGroups`). Held for the user's OK
  (`status.state == waiting`): the header says "Waiting for you", no step
  is marked running, and a last row with a dot in `--accent-warning` says
  "Needs your OK on …" with Review, which opens
  Needs you on the card (the chat's `needsOk`; a room's panel has the words
  only). A finished turn over `FOLD_FROM` rows shows its last
  `FOLD_TO` (12; `FOLD_FROM` 20) under one line that counts everything
  above, kept or not ("370 earlier steps · Show the last 42"); a live turn
  is already capped by the Mac. Long runs are compacted one way, for desk
  and phone: `foldRuns` (`companion-protocol/turnLines.ts`) makes
  neighbouring steps with the same words and kind one row with a count
  ("Took a screenshot … ×4", `AgentWorkRuns.tsx`), opened to each step with
  its time; never one that failed, was declined, asked a teammate or has
  something said between. The phone doesn't draw it yet. Browser steps say
  what happened by the tool alone (`work::own_browser`: "Opened a page in
  your Chrome · host", "Clicked…", "Typed in a field…"; never the text
  typed, a ref or a path; still ending on the browser and host that
  `siteOfStep` and `reachedForChrome` read). A remark made on the way is
  two lines with Show all. While it runs only a row new to the list
  arrives (`useThreadArrivals`). Between calls the live line and the
  sidebar row say the step that just came back for `JUST_DID_MS` (6s)
  instead of a bare "Thinking" (`justDid`, shared with the phone). Done
  rows lead with the turn's result title, else the first words of the
  user line right before it began (`agentDone`; none for a routine's or a
  queued turn, never the nearest thing said), then how long it took. With
  a card or question of its own open the header says "Waiting for you";
  at home a just-finished turn's size is said by its Done row, not twice.
  Results under Needs you sort newest first. The header's last word is from the line
  the turn is kept under, the phone's five titles: "Working · …", "Waiting
  for you", "Finished · …", "Stopped · …" (`stopped`), "Didn't finish · …"
  (an error line or a failure). Limits: a teammate that has
  already answered is one row, not its steps (the live turn doesn't carry
  them; its chat has them); "Stopped" / "Didn't finish" show only when the
  turn's work is kept under that very line, which was not checked against
  a real stopped turn.
- **What it sent a teammate mid-turn is in the steps too**
  (`packages/companion-protocol/src/turnLines.ts`: `turnSideLines`,
  `turnPeerLines`, `withSaid`; one rule for desk and phone, the stored log
  is unchanged). A `sent_to_agent` line written inside a turn that has steps
  (between its start and end, or since the running turn began) is
  drawn in the panel at its moment ("To Voice", then the text) instead of as
  a "Messaged Voice · idle" chat line. Never moved: a message *from* a
  teammate (it is what a turn answers), an import conversation's lines, a
  line with a card or result, a room's, a line outside any turn with steps,
  the line a search jumped to. It is not the only sign of work waiting on
  the user: a teammate that needs an OK shows in the sidebar, Catch up and
  the "needs you" bar over the composer in every chat. What is lost from
  the chat is the teammate's live state beside "Messaged Voice"; the panel's
  ask step shows its steps while the call waits.
- **The step it's on right now** (`work::LiveCall`, `AgentLiveStep`): from
  the moment a call starts, the status's `work.current` carries its words,
  when it started (its own timer in the opened list, "5:32"), whether it's a
  known slow tool (`describe::Slow`: after a minute, a quiet "Test runs
  usually take a few minutes"), and what it has printed so far, only
  where the engine streams it (Codex's app server sends
  `item/commandExecution/outputDelta`; Claude Code's stream-json carries
  only `tool_progress` heartbeats, so its "Show output" says "Output
  appears when it finishes"). Output lines are stripped of escapes, then
  redacted and scrubbed like a label: the newest 20, sent at most once a
  second. After ten minutes, **Stop this step** (`agents_stop_step`) ends
  that command's process tree, found under the engine's pid by the start
  of its command line (`liveness::needle`); the engine sees it end and the
  turn carries on. Between calls the line says "Thinking".
- **Finished steps keep their words** and add what was observed: how long
  it took (`endedAt`, shown from 10s) and, for a test run, the counts the
  runner printed ("Ran the Cypress tests · 6m 12s · 42 passed, 3 failed";
  Jest, Vitest, Playwright, pytest, Mocha, Cypress's table, cargo). A
  command that ran 20s or more, or failed, keeps its last 20 lines
  (`output`, on the stored timeline only, never on the live status).
- **Alive or stuck** (`work/liveness.rs`): every engine line is a sign of
  life, and a sign of *progress* unless it's a heartbeat (Claude Code's
  `tool_progress`). Every 15s the running command's processes are looked
  up (`ps`, under the engine's pid); one using the CPU counts as progress
  too. Shown only on demand: clicking the step reads "Last activity 4s ago
  · using the CPU". With no progress for 3 min (6 for a slow tool),
  `work.quietSince` is set and the working line reads "No progress for 5
  min" with **Check on it** (`agents_check_on`: what the app can see now,
  in one line; the engine can't be asked mid-call without interrupting
  it, so it isn't) and **Stop**. A command whose process was seen and then
  gone (or a zombie) for 2 min while the engine never reported it back
  ends the turn with a line saying so (`HUNG_NOTE`).
- **In the lists**: a working agent's row (sidebar, What's in flight)
  says the step and how long ("Running the Cypress tests · 5m") or "No
  progress for 5 min", never "Working…". The avatar looks around while it
  works (no blink, no ring around it) and presses once, like a key, when
  the turn ends.
- **Stored** beside the log, never in it: `turns/<message-id>.json`, sent
  again on `agents://message` when the turn ends, and applied only to the
  paged chat reads (desktop and phone), after the log's lock is released,
  with one listing of `turns/` per page. Search, summaries and the shared
  files list never read them. `messages.jsonl` stays append-only; older
  builds show no timeline.
- **Read when opened**: the steps were most of a chat page (66 of 111 KB for
  150 lines), so a page asked for with `lazyWork` (the desk) or
  `work: 'summary'` (the phone) carries each timeline as its folded line only:
  counts, times and files, `steps: []` and `stepsOmitted: true`
  (`work::omit_steps`). Opening a "What it did" reads that one turn
  (`agents_turn_work`, the phone's `agents.workSteps`), once per window
  (`lib/turnSteps.ts`, the phone's own). A reader that doesn't ask, an older
  phone, a room's thread and the live turn (on the status) still get steps
  inline, and a page without `stepsOmitted` (an older Mac) is shown as it came.
- **Pruned**: an agent keeps the newest 500 timelines, and past its newest
  100 none older than 90 days; the replies stay, only what they did is
  forgotten. Deleting an agent removes its home and so its timelines;
  starting fresh keeps them, since the history above the divider is still
  shown.
- **Bounded**: at most 60 steps per turn (the newest; `stepCount` says how
  many there were), 30 file names.
- **Phone**: the message's `work` shows as the folded line and list under it
  (`mobile/src/components/work.tsx`). While it works the working row is the
  desk's line ("Running the tests · 8 steps · 3:00") and opens into the
  steps so far. Live
  steps go only to an app that says it shows them (`hello.features:
  ["work.live"]`); others get the status without `work`, and the overview
  never carries it (it goes out on every registry change).

### Under the hood, desk only (`agents/work/detail.rs`, `agents/briefing.rs`, `commands/agents_desk.rs`)

For people who live in a terminal and want to see what ran:

- **Ran on**: beside the folded line under a reply, the model only ("Opus",
  the Model menu's words, `modelWords`; nothing when no model was recorded,
  never filled from the agent's settings), with the whole record on hover.
  The whole line, "Ran on Claude Code · sam@acme.com · Opus", is in the
  activity panel above that turn's steps (the phone's activity sheet says
  it too, under its status). A receipt under every reply repeated the same
  address down the chat. The engine and account are the ones the runner started
  the turn on (`work::on_ran_on`; the last try's, when a limit moved it).
  The model is only what the engine said: Claude Code's `system/init`
  event, Codex's `thread/start` result (`Step::Model`). Absent when it
  didn't say; nothing is inferred from the agent's settings.
- **Exact command**: a kept step's own words open it (a chevron at their
  trailing edge; no link per step), the command line (or the tool and
  its input) exactly as it ran. It is kept beside the timeline in
  `<home>/turn-detail/<message-id>.json`, never on the step (which carries
  only `hasExact`), so the status, the phone and notifications never see it.
  It passes the Keychain redaction and `work::scrub` line by line before it
  is written, the redaction again as `agents_step_exact` reads it, and is
  clipped to 4,000 characters. Pruned with its timeline.
- **What it was told**: the system prompt the turn was given (the app's own
  sections: voice, work, independence, policy, secrets it has *by name*,
  access, the outside-text note) split at its `## ` headings, plus the
  agent's CLAUDE.md as the engine read it. Read-only, from "What it was
  told" under a turn's steps or the … menu (the newest). Stored once by a
  hash of its text (`<home>/briefings/<key>.json`; turns point at their key),
  redacted as kept and as read, and dropped when no kept timeline points at it.

None of these is a phone or Remote Access surface; only the desk's commands
read them.

- **Hold outward actions for one run** (`agents/hold.rs`, advanced): start
  the app with `MOGBOT_HOLD_OUTWARD=1` in its environment (the brand's slug
  in capitals, then `_HOLD_OUTWARD`) and, for as long as that process runs,
  every agent's effective level is capped at Bold (`policy::chosen_level`,
  so every engine, routines and hand-offs too): pushing, `gh` writes,
  publishing, production deploys, sending mail or messages, payments and
  network writes off this Mac each ask on an ordinary card, and neither a
  plan grant nor a remembered "always allow" covers them. Local edits and
  commits still run. Nothing on disk changes (no agent's stored level, no
  setting); a relaunch without the variable is exactly as before. The
  Chief's chat gets one line at start: "Pushing, publishing and sending are
  waiting for your OK until the app is restarted."
