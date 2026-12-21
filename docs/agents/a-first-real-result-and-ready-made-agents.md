# A first real result, and ready-made agents (`agents/templates.rs`)

The people this is for already run an assistant; what they can't get there is
work that keeps going without them. So the Chief's greeting starts on
pipelines, not one-offs: something starts it (a time, a file, an email, a
GitHub issue), agents hand the work between them, and it ends on a card the
user answers, on the desk or the phone. Four starters and **More ideas…**,
from one catalogue (`packages/companion-protocol/src/chiefIdeas.ts`, re-exported
by `lib/chiefIdeas.ts`), so the phone's chips (`ChiefStarters`) type the same
words. Each types a whole, specific brief with one blank at its end; none sends
by itself.

The chips are **Brief me every morning**, **Make me an agent**, **Research
it and write it up** and **Plan a trip**: four ways in (every morning, an
agent of your own, work written up, something personal), everyday jobs
someone who isn't a developer recognises, and none needs anything set up, so
the first result lands in the first minutes (the morning brief and the new
agent each run their first one now). **Sort my inbox, draft replies** was a
chip until 2026-11-10: it needs an email app connected before anything comes
back, so it waits in the gallery. Ship fixes and client briefs were chips until a
first-ten-minutes walk-through found them making the first screen read as a
coding tool that asks for GitHub before showing anything; "Run my launch as
a team" went for the same reason ("I'm not launching anything").

- **Brief me every morning**: a researcher reads what's new on the topics
  the user names and a writer boils it down to one short brief, every
  weekday at 8am, the first one right away. Needs nothing set up.
- **Research it and write it up**: a researcher collects sources and a
  writer turns them into a draft with every source linked, then a weekly
  look for anything new. Needs nothing set up.
- **Make me an agent**: the user finishes "It should: " and the Chief
  drafts the agent on one card (a `show` of its name, job, routines with
  their times and the apps it needs, with Make it / Change something), makes
  it only on yes, and runs its first job at once (`first_task`).
- **Plan a trip**: a researcher and a planner, prices checked again every
  few days. Needs nothing set up; nothing is booked without an Allow.
- **Run a big project as a team** (gallery): a planner, a writer and a
  doer, the Chief keeping the plan in a file, and a 9am weekday check-in it
  collects and summarises. The Chief suggests a room for the three and
  itself (New room, see "Rooms"), so the user talks to the whole team at once.
- **More ideas…** opens the gallery (`ChiefIdeasModal`, also ⌘K → "Ideas for
  your team…"), grouped On a schedule / When something happens / Agents
  together / For builders, everyday jobs first: chase unpaid invoices, draft
  the week's social posts, apply for jobs (a scout and a cover-letter
  writer, and a page of every application and where it stands), track
  something (a page kept current, checked every evening), find a place to
  live, watch competitors, sort the inbox and draft
  replies, tidy up meeting notes when they land in a folder (`new_file`),
  research, plan a trip (prices checked again every few days), a big project
  as a team, and two agents arguing it out. Anything that reaches other
  people (sending, posting, submitting, booking, contacting) waits on an
  Allow card. **For builders**, last, holds the ideas that need a code
  project: ship fixes while I sleep (a fixer bound to the repo's project
  takes the top open GitHub issue in its own copy, a reviewer checks it with
  `message_agent`, one Keep / Review / Discard card; pushing waits for the
  user), babysit errors hourly (reproduce, fix in a copy; one line when
  nothing broke, since a routine always leaves its line) and turn client
  briefs into sites (`watch_for` `new_file`, each brief a project handed back
  with `share_result` and Preview). The everyday set came from a beginner
  walk-through: a
  small-business owner and a student found nothing that was theirs. Its foot
  links Ready-made agents and the Phone panel.

**Setup is step one, never a dead end.** An idea may need what this Mac
doesn't have (GitHub signed in, the repo as a project, an email app, a
folder, a paired phone). The gallery line says so ("Your Chief helps you
connect GitHub first"), and `CHIEF_INSTRUCTIONS` has the Chief walk the user
through it in the chat, naming the real places (⌘K → Connect GitHub account,
Projects → Import from GitHub, ⌘K → Connect an app for agents…, ⌘K → Pair a
phone), checking each step before the next. Then the team, then the trigger
(said to run only while the app is open and the Mac awake), then **the first
run now**, while the user is there to choose Always allow for what it will
repeat unattended (a 1am run can't wait for an Allow). Always allow is never
suggested for sending, spending, pushing or anything reaching a client.

**A site comes back on a card, not by moving the window.** `share_result`
takes an optional `project` (a name from `project_list`, resolved against the
real list and refused if unknown), stored on the card as its path; the card
offers **Preview**, which opens the project only when pressed. A revision
keeps the project. The Chief is told not to call `project_open` (which takes
over the window) unless asked. When the turn also left a change card (a
project with git), the result rides on it and that card's own Preview is the
one shown.

The set is fixed, not rotated: two people comparing notes, and a screenshot
and the app, should see the same first screen.

**Existing Chiefs get the new instructions** (`agents::upgrade_chief`, on
every look-up of the Chief, one read when there's nothing to do). Every
earlier default is kept word for word in `prompts::PAST_CHIEF_INSTRUCTIONS`
(add the old text there whenever `CHIEF_INSTRUCTIONS` changes). If one is
found intact in the Chief's `## Instructions`, only it is swapped for the
current text: what the user added around it (or a `### From Ship Studio`
merge) stays, and `write_instructions` keeps the role, heading and `##
Memory`. Instructions the user rewrote (no old default left intact) are
theirs and are never touched or appended to: new guidance tacked onto rules
someone chose could contradict them. The Ship Studio Chief merge also skips
any past default, so stale guidance isn't merged in as the user's.

Research runs on the engine's own tools and account. On
Claude Code every web search and every page opened is a tool call the
approval broker decides. At Steady and above they are reads
(`autoallow`) and run without a card; at Careful a first research turn
can raise several. The Chief and the Research assistant used to warn
"I'll ask before searching the web" up front, which was false at the
default level (seen live: the Chief told a new user each 8am run would
ask); now they mention Always allow only once a search has shown a card. A search's
card offers **Always allow web searches** (a `Tool` rule on `WebSearch`,
`permissions::suggest`); a page's card offers its one host, so each new
site still asks once. On Codex, web search is Codex's own built-in tool
(seen as `webSearch` items): it doesn't come through the broker, so it
runs without a card. There is no WebFetch on Codex; a command that
reaches the network is sandboxed and asks to escalate, with a card.
Whether a user's Codex has web search turned on (and live or cached) is
Codex's own setting, which the app doesn't read, so Research there may
find it can't search and says so, per its briefing. The briefings tell a
Codex agent not to promise cards it won't raise. Not verified: a live
Codex research turn.

A prompts.rs test holds each line of `CHIEF_INSTRUCTIONS` the ideas lean on.
Not verified: any of the pipelines on a live engine end to end (a night's
fix, a reviewer hand-off, a triggered site), and whether a routine turn at
1am stalls on an Allow the first run didn't cover.

**Ready-made agents** (role templates) are one catalogue,
`src-tauri/src/agents/templates.json`: Research assistant, Inbox triage and
Weekly review, each a name, role, colour, briefing and its own starters. The
backend reads it (`templates.rs`) and the desktop imports the same file
(`lib/agentTemplates.ts`), so what the dialog shows is what the agent gets.

- **The Chief** sees a "Ready-made agents" section in its prompt
  (`templates::chief_section`) and creates one with `create_agent`'s
  `template`: the template brings the role, briefing and colour; `role` and
  `color` override, and `instructions` is *added* under "About the user",
  never instead of the briefing. Only `name` is required.
- **New agent** starts with "Start from" (Blank and each template, a
  `SegmentedControl`). Picking one fills in the name, role and briefing, all
  editable; switching replaces only fields still showing the last template's
  words. ⌘K has one "New agent: <title>…" per template
  (`agents.template.<id>`).
- **The agent** records `template` (registry field, omitted when none). Its
  first open shows the template's starters instead of the generic ones, also
  when the Chief made it and its chat holds only "Created by" notes.
- **Inline connect, only where honest.** Only Inbox needs anything (`needs:
  "mail"`): it reads email through an app the user connects. The dialog and
  the agent's first open say so in one line ("It reads your email through an
  app you connect, such as Gmail.") with **Connect an app…** opening Apps
  (Claude Code agents; on Codex the line says to connect it in Codex). Nothing
  claims an app is or isn't connected: the engine lists its apps only once a
  turn starts. The briefing tells the agent to check, say so in one line and
  stop if it has none, and never invent a message.
- **Phone**: `agents.templates` (read-only; a Mac that serves it accepts
  `template` on `agents.create`) lists them without briefings; New agent shows
  "Start from" chips and the Mac fills in the briefing. The phone's Chief chat
  has no starters, and apps are connected on the Mac.

Not verified: a real turn on each template (briefing quality is untested
against live models; `scripts/agents-e2e.sh behaviour` doesn't cover it yet),
and Inbox against a live Gmail connector.

## Describe the agent you want (`agents/draft.rs`)

The New agent dialog opens on one field, **Describe the agent you want**,
with a specific example as its placeholder (⌘K → "Describe a new agent…"
opens it too). **Draft it** (or ⌘Enter there) asks the engine new agents
start on for the whole agent (`agents_draft`): a name, a colour, a one-line
role, a briefing, up to four routines and the apps it will need. The draft
fills the dialog's own fields, all editable, and adds one review list,
**Routines**, each ticked; Create makes the agent with the routines still
ticked (`agents_create`'s `routines`). "Start over" puts the one prompt back.
Nothing is made before Create. The draft opens on its review: its key folds
to the avatar beside the name (one click opens colour, icon and key), since
the open picker pushed the briefing and routines below two thousand icons; on
the phone the key beside the name does the same, and the review takes no
keyboard until a field is tapped.

- **One sealed call, no tools.** Claude Code with `--tools ""`, no MCP
  servers, `--setting-sources ""`, no slash commands, no session kept, in the
  temp folder; Codex in `exec --sandbox read-only`. The description is fenced
  and called data in the prompt; the answer is parsed as the last JSON object
  and checked field by field (name ≤ 40, one-line role, a colour the app draws
  and nobody wears, else the first free one).
- **Only what the app can stand behind.** Each routine's `when` is read by
  the routine grammar (`schedule::check`) and shown as it read it ("Every
  Friday at 16:00"); one it can't read comes back with `problem`, shown, and
  can't be ticked: never guessed into a time. Steps are checked as a
  routine's steps; the draft is told to split "draft, then post" into two,
  the second `askFirst`. Apps are named only as what it will ask for ("Uses
  Slack. It asks you to connect it the first time it needs it."), never as
  connected. Each routine that can't be set at Create leaves a line in the
  new agent's chat saying which and why.
- **The Chief does the same in chat.** `create_agent`'s description: an agent described
  in one message is drafted in one short reply (name, role, briefing,
  routines with times, the apps) with "Make it?"; on yes, one `create_agent`
  with `routines`.
- **Phone.** On a Mac listing `MAC_FEATURES.draft` (`agents.draft`), "Describe
  the agent you want" takes a sentence or two and **Draft it** asks the Mac;
  the draft fills the name and colour, and a review below ("What it knows",
  editable; Routines with a switch each; the apps line) feeds
  `agents.create`'s `instructions` and `routines`. A draft counts toward the
  phone's new-agent limit, since it spends the user's plan.

The idea (one prompt, a reviewed draft, then save) is OpenBot's
(openbot.run, studied from its README and docs only, PolyForm Noncommercial:
no code, copy or assets taken); the design, the grammar check, the sealed
call and the review are this app's.

Not verified: drafting against a live Claude Code or Codex account (the
prompt, the parse and the review are unit-tested on recorded shapes).

## A new agent speaks first (`agents/starters.rs`)

Every agent made from the desk, the phone or the Chief's `create_agent` opens
on a stored welcome in its own voice (one or two sentences; no model turn,
like `CHIEF_GREETING`) and three tasks under it. Tapping one sends its words
as the user's message; they are kept in `<home>/starters.json`, carried on
the overview as `starters`, and removed by `runner::record` the moment the
user sends anything.

- **Where the words come from.** The draft returns `welcome` and up to six
  `starters`, each with the apps it `needs` (a need outside the draft's apps
  is dropped). The Chief can pass `welcome`, `starters` and `apps` to
  `create_agent`. A ready-made agent adds its own send-as-is buttons. Without
  a welcome: "Hi, I'm <name>. <role>."
- **Only what it can reach** (`starters::choose`, pure and tested). Each app
  the job needs is checked against what the app already knows, no call made
  to find out: a working connection granted to it or a connector its engine
  listed (`team_reach::facts`), and for GitHub `gh` signed in. A browser being
  on doesn't count. A task is offered only when every app it needs is
  reachable; when one isn't, the first of the three is "Help me connect
  <app>" (one ask, however many are missing). Then, in order: the creator's
  tasks, its first routine's first sentence (only when nothing is missing),
  its bound project, "What's new in <app>?" for a reachable app, and tasks
  that need nothing. Too long to read at a glance (over 70 characters) is
  skipped, never cut.
- An agent the Chief starts on a `first_task` gets the welcome but no
  starters: it is already busy.
- **Then what it will do on its own.** Each routine set at Create leaves one
  line after the welcome, with when it runs and its first run ("Set up a
  routine: Brief me on Acme · every weekday at 8:00 AM, first run tomorrow at
  8:00 AM", `mcp::routine_time_line`), so a routine made in one sentence is
  seen to be set; one the grammar refused says which and why in its place.

Not verified: a fresh agent's reach is usually just `gh` and its project
(its engine lists connectors only once a turn runs), so most first opens
offer the login ask when the job needs a connector.
