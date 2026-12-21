# @mentions and What's in flight

- **@mentions.** Typing `@` in the composer opens a small menu of your other
  agents (the app's menu surface; the field keeps focus: ↑ ↓, Return or Tab,
  Esc). Picking one writes `@Name`. `agents_send` takes the mentioned ids,
  keeps only real agents other than the recipient, records them on the
  message as `mentions: [{id, name}]`, and adds one line to the prompt
  (`prompts::mentions`): for the Chief, "delegate this to them with
  message_agent"; for anyone else, "involve them". No new routing: the
  recipient does it with `message_agent`. The bubble tints each recorded
  `@Name` in that agent's colour. A name typed without the menu still counts
  if it matches an agent exactly.
- **What's in flight** (⌘K, id `agents.team`, or the bell beside the sidebar
  toggle, which counts what waits on you) is ordered by attention
  (docs/design/in-flight-board-2026-11-10.md), each heading with its count
  ("Needs you · 5") and present even when empty: **Needs you** (pending
  approval, login and question cards, answerable in place with the
  card's own buttons, and turns that didn't finish, with Retry or Sign in;
  the first two agents open with their cards, the rest wait one line each in
  the order they asked and open as the ones above are answered; empty, one
  line: "Nothing needs you"), **Working now** (the live step and elapsed
  time, and Stop, which confirms first), **Finished recently** (agents with
  unread replies, each by its result card's title or its reply's first
  line), Paused (only while a usage limit has someone, with Retry at the
  reset), then **Everyone else** as a quiet grid of small keys (the name, a
  bound letter, a state only when it is news such as "Paused until 5:02 PM";
  what it last said on hover or focus), and Coming up (the next three
  routines). Arrow keys move between rows and keys (never j/k: a letter is
  an agent's own key). Every row opens that chat; a reply opens it at that line. It
  reads only the store: statuses and check-ins from the registry, cards and
  replies from each chat's recent lines (live for chats open this session,
  otherwise the last 20 lines, re-read when that agent's row changes; a
  chat with an open card reads a page). Hidden agents are left out. While
  it is open no chat is on screen, so replies keep counting as unread. It is
  never restored on reopen: Agents comes back to the last conversation.
  An answered card shows what it resolved to ("Allowed · Lead Gen is
  carrying on") for 1.2s, then folds away, and focus moves to the next
  card's Allow (or the next row). Long field values clamp to two lines with
  "Show all"; cards span the row's text column. The Chief of Staff is created
  pinned (an ordinary pin: unpin it and it sorts by recency).
- **Sidebar order** (`lib/agentsOrder.ts`, `useAttentionOrder`): pinned on
  top, then within each, waiting on you → working → most recent activity.
  It holds still while the list is in use (pointer over it, or scrolled,
  clicked or keyed through in the last 2s): only new agents are added at the
  end and deleted ones dropped. It re-sorts once left alone for 2s, when the
  window comes back to the front, and at once on a pin or unpin; otherwise at
  most once every 4s (`RESORT_MS`), the rows sliding to their places (FLIP).
  The "Needs your OK" row comes and goes at those same moments ("All
  answered" while it waits to go). Every row is one fixed height: the line
  under the name is one line, cut with an ellipsis; a working row's step is
  steadied (`useSteadyLine`, the phone's rule shared in the protocol package:
  1.8s per step, "Thinking" only after 2.5s) and its time sits in a fixed
  column of tabular figures. Keys in the list are at rest (only an agent out
  of usage dims); a working row's dot is the running blue the panel's Now
  rows use, a waiting row's pill the amber. Scrolled, rows fade out under the
  pinned Needs you row over 24px (`data-more-above`, `useMoreBelow`), as they
  do into the footer. Other lists
  (switcher, Quick Entry) still use `sortAgents` (pinned, then recency).
- **Folders** (`agents/folders.rs`, `lib/agentGroups.ts`, `AgentGroupParts.tsx`),
  optional: nothing shows until the first folder is made ("Website", "SEO",
  "Outreach"). Made from any agent's right-click menu (**New folder…**, which
  files that agent in it), a folder header's menu, ⌘K → New agent folder…, or
  by asking the Chief (`file_agent`, Chief-only: no folder lists them, "none"
  takes an agent out, a new name makes the folder). They live on this Mac in
  `agents/folders.json` (the folders, in order, and where pinned agents sit),
  each agent's folder in its registry entry (`Agent.folder`), so the desk, the
  phone (the overview's `folders`) and the Chief see the same ones; every
  change is said with `agents://registry`. The Chief stays first, outside any
  (`folders::file` refuses it). Each folder is a folding header (chevron,
  name, count) with its rows in the attention order; a dragged row or the
  row's menu (Move to …, Remove from folder) files an agent; an empty folder
  holds one agent-sized place (a dashed key, "Drag an agent here", one row tall; with an agent dragged over the folder, header and row share the selected fill, the key turns solid and it says "Drop to move here"); a header's menu has Rename…, New folder…, the
  pinned choice and Remove folder (its agents go to "Not in a folder").
  **Pinned agents** sit in a "Pinned" section above the folders, or first in
  their own folder (the header menu or ⌘K → Show pinned agents in their
  folder / at the top). ⌘K → Group agents by project groups by bound project
  instead, and Show agents in one list turns folders off in that window
  (Show agents in folders brings them back). The view choice, folds and sort
  order stay per window in localStorage (`shipstudio.agents.groups`); a
  window's own groups from before folders lived on the Mac are brought there
  once by name (`agents_folders_bring_in`, `broughtIn`). The **Rooms**
  section uses the same header and folds the same way (its fold is kept with
  the folders'); folded, the open room and any that is unread or waiting on
  you still show.
- **One column.** Every label in the list (names, the Hidden and folder
  headers, an empty folder's line, a room's name) starts on the names'
  column: the row's inset, the md key (`--agent-key-size-md`), the gap. Room
  badges are the key's size. The New agent / New room actions under the list
  share the footer rows' column instead, since they sit with Routines and
  Usage.
- **Keyboard.** The list is one Tab stop: the open agent or room, else the
  first agent. ↑ ↓ Home End move through agents and rooms alike; Shift+F10
  or the context-menu key opens a row's menu.
