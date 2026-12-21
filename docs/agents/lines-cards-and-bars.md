# Lines, cards and bars (`components/agents/AgentCard.tsx`)

Everything in a conversation that isn't something someone said is one of
three surfaces, so a chat with a request, a copy to keep and an import going
at once still reads as one product:

- **Line** — one quiet centred sentence, no surface, that wraps (never cut
  with an ellipsis: the cut half is usually the reassuring part). Something
  that happened: notes, the fresh nudge, "Started fresh · memory kept", a
  usage limit. At most one text action. A routine's run is one too
  (`AgentRoutineLine.tsx`): "Routine · Services health check", the routine's
  name read from its instruction (`routineLabel` in `lib/routineLines.ts`:
  the first line up to a sentence end, an aside, a colon, anything quoted or
  a path; never a path or a command), with the whole instruction behind
  **Show**. Runs of one routine in a row that each gave the same short
  answer are one line, "Routine · Services health check · ran 3 times, same
  answer", with the answer once under it and **Show** for every run
  (`quietRunGroups`: the routine's own on-time runs, the same instruction,
  each followed by one plain reply of at most 280 characters, word for word
  the same, with nothing but a time divider between; a card, a result,
  blocks, a question, files or a different answer is never folded). Display
  only: nothing stored changes.
- **Card** (`AgentCard`) — something that wants a decision or holds a
  result: approvals, a session's question, secret requests, import consent
  and review, the change card, the result card (`share_result`; a project
  copy's change card sits inside it, without a second surface), a real
  failure. Icon (semantic — a shield,
  a lock, a folder, a download; the warning triangle only for real danger),
  title, a muted source line ("Acme Site · in demo-site"), the body, a muted
  note, then the actions **right-aligned with the single affirmative last**.
  The affirmative (Allow, Save, Keep changes, Import) is the neutral
  `strong` button, never the accent (docs/design-system.md, "Answers are
  neutral"). `danger` only for what destroys work (Discard, Delete).
  Answered, a card becomes its outcome line.
- **Bar** (`ConversationBar`, stacked by `ConversationBars`) — the state of
  this conversation until it ends, in the reading column directly above the
  composer, in a fixed order: import, other agents' requests, what the engine can't do, a
  key in the draft, dictation blocked, to-dos from before an update. The bars,
  the live row while the agent works and the composer are one stack: the same
  width, corner and hairline, `--agents-dock-gap` (8px) between its parts and
  `--agents-dock-clear` (24px) between the last line of the conversation and
  the stack, never a third distance. At most two show; the rest fold into
  "N more". A key in the draft never folds: it guards something the user is
  about to do and can't take back, so it always shows and the others fold
  around it. A bar says the state, never repeats the card's question, and
  never points at "the card". Nothing spans the pane under the header.

The **header is identity only**, at its leading edge: key and name, then
quiet chips (project, the account its last turn ran on as an email's name
part, the conversation). The role is the name's tooltip and in the agent's
sheet, not a line in the band. At the trailing edge Usage, Routines and Model
are one family (a ghost button each, an icon and a word, one height, 4px
apart) and the … menu; narrow, the account chip goes, then the words, then
the project chip. What an agent is doing is said once in its sidebar row and
once in the conversation (a bar or the working line) — never a third time up
there.

## Needs you: one place per surface

One pending request is said once per surface, by one signal that means one
thing:

| Surface | Where "needs you" shows | Not also |
| --- | --- | --- |
| Sidebar | The **Needs you** row under Search and the bell beside the sidebar toggle (`InFlightBell`, "Needs you · 2") both open the Needs you queue; with nothing waiting the bell opens What's in flight. Each waiting agent's row says it once, in its **Needs your OK** pill | No "Needs your OK · N" row in the list; no amber dot at the row's right |
| Open chat | One waiting card shows as itself; two or more are one "Waiting on you: … · Review" line where they would have stacked. The **Needs you** bar above the composer counts what waits elsewhere, with **Review** | Not in the header |
| What's in flight | Its row under Needs you; a row with cards opens the queue on them | No cards answered here |
| Phone | The **Catch up** tab, its badge counting its rows (cards, not agents); the app opens there when anything waits (docs/mobile.md, "Catch up") | No bar for it on Agents; each waiting row keeps only its own label |

The sidebar's right-hand column has one meaning: **unread** (the dot), with
the working spinner as its only other mark. A row's state (waiting on you,
didn't finish) is in its pill, never also a dot beside it. On the collapsed
rail, where pills aren't shown, the state dot rides on the agent's badge
instead. The row is name + one status line; its role is the chat header name's tooltip
and the row's tooltip, never cut to a few letters beside the name.

**The Needs you queue** (`NeedsYouQueue.tsx`, order in `lib/needsYouQueue.ts`;
17 Dec 2026, the owner: "you go back to open Mogbot and there's 8 bazillion
different things… anything you need to review or do for your agent is in a
clean queue"). Every card waiting on you, in one dialog, one at a time: the
agent's key, the job it is for (the user's own ask that started that
conversation, cut to a few words; nothing when that is not known), "2 of 7", the
card exactly as the chat draws it (`ApprovalCard`, answered through the same
`answerApproval`, so sign-ins, secrets, questions, plans and drafts behave as
they do in the chat), then **Open chat** and **Skip** (to the back, not
answered). An answer brings the next one up by itself; at the end it says
"Nothing is waiting on you." and closes. Under the card, "7 things from 3
jobs" and one quiet row per job. Order: jobs holding a go-live / plan card
first (one yes covers many steps), then a job an agent is stopped on right
now, then oldest first; within a job its plan card, then oldest first; jobs
keep their place while the queue is open. Opened from the sidebar row, the
bell, the chat's bar and lines, ⌘K **Needs you**, ⌃⌥C and a notification for a
card still waiting. The setup checklist's logins stay on the checklist. It
replaced Catch up (a page with its own Allow / Deny that sent anything else
to the chat) and the requests bar's Review panel (a third place answering the
same cards). A session's question reaches every chat its work touched; in a
chat that isn't its owner's it is left out of the conversation and waits in
the queue instead.

Vocabulary, one word per idea: a **request** (answered with **Allow /
Deny**; "Needs your OK" wherever something waits on you — sidebar row, What's
in flight, the phone); **copy** only for a project copy; **conversation**,
never "session", in what people read; **Start fresh**, **Review changes**, **Preview**,
**Open in <project>**; **logins** for what an agent needs signed in; "Mac"
where the copy means this computer. No branch names, exit codes, tab
numbers, "via connector" or "(import)" in anything a person reads.
