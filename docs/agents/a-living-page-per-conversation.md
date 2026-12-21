# A living page per conversation (`src-tauri/src/agents/page.rs`)

Answers: **where do I look for work that goes on?** A job search, a project's
status, a reading list, a running budget: the conversation gets one page,
pinned above its chat on desk and phone, that the agent and the routines
running in that conversation keep current, instead of a trail of
point-in-time messages and result cards.

- **Asked for where tracking is the job.** Whether an agent pins one isn't
  left to the model alone: the "Help me apply for jobs" starter asks for a
  page of every application and where it stands, "Track something for me"
  is a page from the first line, the Chief is told to have the agent keep a
  page for work that changes over time (`CHIEF_INSTRUCTIONS`), and a
  drafted agent's briefing says to keep one for that kind of work
  (`draft::prompt`).
- **Blocks, nothing new to draw.** The `page` tool takes blocks exactly as
  `show` does, each through `blocks::parse` (so the same limits, no HTML,
  http(s) links with no credentials), plus an `id` the agent picks
  (`applications`, `next-steps`). Nothing on a page answers: choices,
  comparison and form are `show`'s, images `share_result`'s. A page holds
  at most 12 blocks and 96 KB.
- **Patched by id.** A call sets the blocks it gives (an id already there is
  replaced in place, a new one goes at the end), removes the ids in `remove`,
  and `replace: true` makes the given blocks the whole page. A new page needs
  a `title`. A call with nothing in it reads the page back (its blocks and
  ids). Leaving the page empty is refused: unpinning is the user's.
- **Every version kept.** A change is the next version, with what changed
  (`Changes`: blocks added, changed, removed, renamed), the agent's
  one-line `note`, and whether a routine's turn made it (`by_routine`, from
  the run's ticket) and which (`routine`, its name, when the turn ran exactly
  one routine: `runner::routine_running`). The history line reads "by Log the
  day's card spend", or "by a routine" when it isn't known which
  (`pageByLine`). An update that changes nothing makes no version. The
  last 30 versions are kept, oldest dropped first; the numbers keep counting.
- **Beside the log, never in it.** `<home>/pages/<conversation>.json`, one
  file per conversation; `messages.jsonl` is untouched. The trace in the chat
  is the step in "What it did" ("Updated the page"). `agents://page`
  (`{ agentId, conversation }`) tells the desk to read it again.
- **Which conversation.** The one the turn runs in (`conversations::loaded`),
  so a routine set up in a conversation updates that conversation's page.
  A turn in a conversation with a page opens with one line naming it, its
  version and its block ids (`page::turn_note`, only when there is one): the
  rule is taught in the tool's description, and the system prompt is
  unchanged, so the budgets in `prompt_budget_tests.rs` stand.
- **Safety.** On top of blocks' checks, nothing that looks like a key, a
  token or a password (`connector::looks_like_secret`) or a value the user
  stored as a secret (`secrets::redact`) goes on a page, title and note
  included. A turn answering outside text changes the page only after a
  card ("Update this conversation's page?" / "Pin a page to this
  conversation?", saying what would change); refused, nothing changes. The
  whole update is checked before the card, so a card never asks about a
  change that can't be made.
- **Rewind and fork.** A page isn't part of the chat a rewind folds: a
  rewind leaves it as it is, and both its confirm (`rewindPageClause`) and
  its line say so ("The page “Budget” stays as it is (v4); it isn't
  rewound."). A fork starts with the page as it was before the message it
  forks from (`page::as_of`: the kept versions made before then, the newest
  current, in a file of its own), or with no page if there wasn't one then
  or those versions are no longer kept; its line names the version.
- **Pinned, or not.** A new page is kept but *not* pinned: nothing sits above the chat that the user didn't ask for (a Cade's-pipeline card appeared that way when new pages were pinned by default). The agent passes `pin: true` only when the user asked for a page or tracker there, a routine's turn never pins one, and otherwise the user pins it from the chat header's Page button. The user can unpin it (desk or
  phone, `agents_page_pin` / `agents.pagePin`); updates carry on and it stays
  unpinned until they pin it back, and the agent is told so in its receipt.
- **Desk** (`components/agents/ConversationPage.tsx`, `lib/agentPage.ts`):
  under the chat header, in the conversation's column: a bar (fold, title,
  "Updated 3 min ago by Log the day's card spend", unpin) over the page's
  blocks, which scroll inside
  a band capped at the smaller of 40% of the window and 320px, so the chat
  keeps the window. It is furniture, not a reply: the band is a tint off the
  chat and its tiles lie flat (a hairline, no lift), so a metric on the page
  never looks like one in a reply (`agents-page.css`). Pressing the "Updated"
  line opens a popover listing every kept version, newest first, with what
  changed in words (`pageChangeLine`, block titles where they have one) and
  the note, so the page itself doesn't move; pressing one shows it as it was,
  read-only, with "Back to the latest". Folding is remembered per conversation on
  this Mac; until the user picks, a window 820px tall or less starts it
  folded (`SHORT_WINDOW`). Unpinned, the header has a pin button to bring it back; ⌘K has
  "Pin / Unpin this conversation's page".
- **The page and its routine name each other.** The bar names the routine
  only when the newest version was its run ("by a routine" when the Mac
  couldn't tell which); the version number is for the history ("Version 4 ·
  3 min ago"), never the bar. The history opens on "“Log the day's card
  spend” keeps this page up to date" (`pageKeptByLine`: the newest named
  routine in the history). The other way round, a routine's row (desk
  popover, phone agent screen) says "Keeps “November budget” up to date" when
  the page of the conversation it runs in has a version made by it
  (`routinePageLine`, matching the name the Mac records,
  `routine_steps::routine_name`); nothing is claimed for one that hasn't
  touched it. A new routine (or one being changed) in a conversation with a
  page says "Runs in this conversation, so it can keep “November budget” up
  to date" over the picker (`routineCanKeepPageLine`).
- **Phone** (`components/ConversationPage.tsx`, `lib/page.ts`): the same band
  above the messages, on a Mac that lists `agents.page` (the "Updated" line
  on a second line under the title: 402pt has no room for both); read again when the
  conversation on screen changes and as the agent's turn moves on. Fold
  (for as long as the app runs), versions, an older one, Unpin. The same
  tinted band and flat tiles (`FlatBlocks`), capped at 40% of the screen and
  320pt; on a phone-height screen it starts folded to its bar until opened.
- **Wire**: `agents.page` and `agents.pageVersion` (read-only, not audited)
  and `agents.pagePin` (audited "pinned/unpinned the page of …"); types and
  the pure rules (`readPage`, `pageUpdatedLine`, `pageChangeLine`) in
  `packages/companion-protocol/src/page.ts`.

Tests: `page_tests.rs` (validation, patches by id, history and its cap,
storage beside the log, pinning, the card's words), the fake-engine scenario
`page` (a turn pins one, a routine updates it as v2 and is told it's there,
unpinning stands, outside text waits on a card and a no changes nothing),
vitest (`ConversationPage.test.tsx`, `page.test.ts` against the Mac's
fixtures), jest (`conversationPage.test.tsx`). Harness `agents-page`,
`-history`, `-older`, `-folded`, `-unpinned`; qa:web `page-chat`,
`page-history`, `page-folded` (the mock Mac's hidden "Budget" agent).
Not built: a library of every page across agents, and re-pinning from the
phone (the desk's header button and ⌘K do it).
