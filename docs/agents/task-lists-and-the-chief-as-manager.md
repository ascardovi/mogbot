# Task lists and the Chief as manager (`agents/tasks.rs`)

*Frozen 16 Dec 2026.* The app no longer keeps task lists, chases open asks
(`tasks::tick`), keeps the list at the end of a turn (`tasks_keep`) or puts
a board in the Chief's briefing: each engine keeps its own to-do list, and
what one agent asked another is `<home>/handoffs.jsonl` (`runner::handoffs`,
"Asking a teammate"), which now feeds the sidebar's subline and the phone's
tasks. An old `tasks.jsonl` is read-only: its
open lines show once as one bar above the agent's composer, "N to-dos from
before this update" (the lines behind **Show them**), with **Keep in memory** (one line in its memory) or
**Clear** (the file is renamed `tasks.before-update.jsonl`, never deleted;
`agents/old_todos.rs`). The task edit commands (`agents_task_add` / `move` /
`drop`, phone `agents.taskAdd` / `taskMove` / `taskDrop`) answer "Agents keep
their own to-do lists now" and are no longer advertised to the phone. What
follows is how it worked.

Observed on the 18 Nov calls: an ask given to an agent was gone once it got busy, two agents with
near-identical jobs (Apollo PM, Apollo Finances) both got the same update, and nobody could see who
was overloaded.

- **One list per agent**, `<home>/tasks.jsonl` (one line per task), kept by the app. A request from another agent
  (`message_agent`) lands on the helper's list as it is delivered, deduped (the same ask from the
  same sender is bumped, never doubled); the helper's turn answering it marks it done, ending in an
  error marks it stuck. The agent adds the user's asks it can't finish in one reply with `task_add` and moves them with
  `task_update` (doing one at a time, next, waiting on the user, done, dropped with a reason); `tasks`
  reads (`list`, `board`). Every turn's briefing ends
  with the agent's own open list, so a restart never loses one.
- **Busy** is a plain rule: 10 or more to do, or one open line over a day with no movement (a line
  waiting on the user doesn't count). Never a model's judgement.
- **The board.** The Chief's briefing carries every agent's job (its role in a few words), open
  count, oldest age, overloaded or stuck flag, what it is doing now and its first ask, capped at
  1,400 characters, plus who has nothing open. `message_agent` tells the sender when another agent
  already has a like ask open (word overlap of 70% of the shorter), so it tells that agent instead
  of doing it twice.
- **Chasing.** The scheduler tick (every 5 minutes at most) nudges an ask still open after 3 hours
  (8 for the user's own asks on a list), as a request from whoever asked, twice at most and a line at most once a day. Never while
  the agent is busy, has a message queued, in quiet hours or in "Save my
  limits". One nudge per agent per tick, naming the oldest due line and up to two more from the same
  asker; only lines a nudge names count as chased (`tasks::pick_chase`). A line nobody can nudge (the
  Chief's own asks: it would be nudging itself) is passed over, never in the way of the rest: it used
  to stop the whole list, so none of the Chief's 83 open lines on this Mac was ever chased, nor any
  teammate's ask behind them. After the second nudge goes unanswered for another wait, a line is
  marked stuck, once, and the Chief's chat gets one line per tick for everything that went stuck
  across the team, each with who has it, the first five by name (`tasks::stuck_line`; nothing goes
  silent). The Chief's own asks are never chased or marked stuck: they are in its chat already.
- **Desk.** What's in flight has an "Team tasks" section: each agent with something open, an
  Busy or "N stuck" pill, its first asks and how old (`agents_task_board`). Harness:
  `agents-inflight-asks`.
- **Honest asking** (every agent's prompt, "Do you have what you need?"): check memory, the team
  record, files and tools first; ask one specific question for what only the user or a teammate has,
  and put the task on `wait`; never fill a gap with invented numbers, names, links or filler.
- **End-of-day check-in: removed** (17 Dec 2026, the owner's cut). Nothing is posted; its saved
  setting is left on disk, unread. An old session calling `set_end_of_day` is answered in one line
  (`mcp::retired`); an older phone's `agents.endOfDay` reads it as off and `agents.setEndOfDay` is
  refused in one line. The agent sheet's Open asks still reads `agents.tasks` (`tasks::load_of`,
  read-only; `mobile/src/components/OpenAsks.tsx`).
- **Interviews** (Chief prompt, "Interviews"; ⌘K `agents.interviewMe`, `agents.train.<id>`): no new
  engine. A palette command sends the Chief a plain message; its prompt runs one question at a time
  (six at most), summarises, asks for one yes, then saves: "me" into its memory (and offers agents),
  "train" via `read_agent` then `update_agent` with a merged "## Job description" and routines. Works
  by voice through Talk. The Chief offers the "me" interview once after the user's first ask when it
  knows nothing of their work.
- Not yet: the phone's view of the lists; the user adding a task by hand.
