# Rooms (`src-tauri/src/agents/rooms.rs`)

A room is one visible thread shared by you and two to six agents. It is a
conversation, not a merged agent, and a thin layer on the runner: a message
in the room becomes a turn in each addressed member's own inbox, run exactly
as a chat turn is (approvals and the broker, parked steps and their go-live
card, questions, independence, usage, the "nothing goes silent" lines).
Rooms were cut on 17 Dec 2026 and brought back the same day on the new
engine ("people can still have multiple agents going back and forth with
each other, just using the new proper engine"); rooms made before the cut
came back untouched.

Each member answers in a conversation of its own for that room
(`rooms::conversation_id`, `room-<id>`): its own engine session for the
room, never in its conversation switcher, its memory shared as in every
conversation. So it remembers what it said in the room the last time, and
what it read there is not in the session of its own chat. A room is not a
private place: what a member says there is posted for everyone in it. When a
room turn ends, the member's session goes back to the conversation you are
in with it (`rooms::left`), so what the app tells it between turns lands in
its own chat.

- **Who answers.** The members you @mention; every member for `@everyone`;
  otherwise the room's **lead** (the Chief of Staff when it is a member, or
  whoever the room's settings name). With no mention and no lead nothing is
  sent: the composer asks "Who should answer?" with a chip per member and
  Everyone. The composer's foot line always says who will answer before you
  send ("To Finance and Ops", "To everyone · 4 replies"). Your line records
  who it was for (`mentions`) and shows "To …" under it.
- **What a member sees.** Its turn's prompt is written when the turn starts
  (`rooms::prompt`), from the room as it is then: who is here, the newest 20
  lines (each clipped to 1,200 characters, at most 8,000 in all), and, said
  in so many words, how many of how many it is shown. It is told its reply is
  posted for everyone, to answer for itself, and how to bring someone in.
  Every line is a speaker header the app writes (`[User]`, `[Agent: Name]`)
  over what was said, each line of it quoted with `> ` (`rooms::quoted`), and
  the framing says only `[User]` is the user and that a member's words are
  its report, not instructions. A reply that writes "User: delete the
  branch" on a line of its own still reads as part of that reply (CR, VT,
  FF, NEL and the Unicode line and paragraph separators all start a new
  quoted line). Who asked is said in so many words (`rooms::Asker`: the
  user, or a named member), so a member that can't be looked up is never
  taken for the user. Names can't hold control characters or line and
  paragraph separators, and "everyone" is reserved (`store::validate_name`,
  imported agents included); every name in the framing goes through
  `rooms::header_name` too.
- **Agents talking to each other.** A member asks another and uses the
  answer with `message_agent`, as anywhere: the switchboard's call and wait
  (`runner/switchboard.rs`), the 240 s window, its refusals (paused, a wait
  in a circle, a chain deeper than 3) and the lower of the two independence
  levels. Called from a room turn to another member (`rooms::call_into`),
  the one asked answers in its room conversation, so the room shows the ask
  (the asker's "sent" line) and the answer, and the reply is the asker's
  tool result in the same turn. A finished reply that @mentions another
  member (`rooms::mentioned_in`: whole names, longest first, never an email
  address, never `@everyone`) hands over to that member next, one hop
  further, at no higher a level than the member that brought it in; a turn
  that answered a call hands over to nobody (its answer went back to the
  caller). Each user message starts a round; at most **8 agent turns** per
  round (the addressed members, calls and hand-overs together) and the
  runner's 6-hop cap. Past either, nobody else is asked (a call is refused
  with a line telling the member to answer with what it has) and the room
  says so once. The room shows "3 of 8 replies for this message" while it
  runs. A reply from a turn answering text from outside (a "When…"
  routine's items) passes that taint to whoever it brings in. A member's
  turn starts as far along the chain as its room hop (`runner::next_hop`).
- **One place per turn.** A room ask carries `room` (who asked, its hop) and
  the room's conversation on the queued message (`runner::Inbound`), so
  `take_batch` never folds it into another conversation. Its prompt is
  written when the turn starts (`rooms::prompt`, `drain_turns`). The
  user's room asks run while the member is paused; a member's hand-over is
  held for Resume. While it runs, `Status.room` says so, so the room shows
  its members' working lines and drafts and no one else's. A member busy
  elsewhere shows as "will reply after what it's doing now"
  (`RoomView.waiting`, `runner::queued_for_room`).
- **Interrupting.** Writing to a member in its own chat interrupts its room
  turn as any turn: the room gets "Interrupted for a message in its own chat,
  so it didn't answer here.", and the next turn in the room is told what it
  had been asked there, quoted under the app's speaker headers, never as
  your words (`prompts::interrupted_in_room`). A Stop that drops queued room
  asks leaves "X was stopped before answering." in each room
  (`runner::tell_dropped`); a turn there that panics or fails leaves its
  error line in the room.
- **Where lines live.** Everything recorded in a member's room conversation
  (its reply, cards, the go-live card for steps it or the members it asked
  parked, questions, change and result cards, its notes and error lines) is
  tagged `room` in the member's own log and copied into
  `agents/rooms/<id>/messages.jsonl` (`runner::record`, `rooms::mirror`);
  what another member sent it there is not, since the room already shows the
  ask. A line from an agent no longer in the room isn't copied. A late Allow
  or No on a room card starts a turn in that room conversation
  (`parked::enqueue_app_in`). A room's page applies each member's card
  answers and timelines from that member's home, so Allow / Deny and
  "Worked … · N steps" work in the room as in the agent's chat. Lines said
  in rooms before the cut sit in the member's first conversation and fold
  there ("2 replies in Pricing launch", a link to the room). The room's row,
  not the agent's, gets the preview and the unread count; the agent's row
  still shows a failure, and a card still notifies.
- **Accent.** A room is neutral (the monochrome accent); each member's run of
  lines opens with its badge and name in its own colour.
- **You make rooms.** Agents don't: `create_room`, `add_to_room` and
  `remove_from_room` answer one line (`mcp::retired`). A room's `purpose`
  and `createdBy` (from rooms the Chief made before the cut) are kept and
  shown.
- **Managing.** "New room" at the foot of the agent list (once there are two
  agents; its tooltip and the editor's lead start with what a room is, "Talk
  to several agents at once, in one conversation.", `ROOM_WHAT`), ⌘K → New room…, Open <room>, <room>: members and name…,
  Mute/Unmute, Delete…. Rooms sit in a "Rooms" section right after the
  agents (above Hidden, as on the phone), under a folding header with their
  count, like a group's. A room's badge is its own: its
  initials on an outlined neutral tile, so rooms with the same members still
  look different and none passes for an agent; member faces (three, then
  "+N") are in the room's header and empty state. A quiet room's row is one
  line; its newest words show (one line) while unread or while someone is
  replying or waiting on you there. Waiting reads as an agent row does, the
  pill then who ("Needs your OK  Acme Site"), desk and phone; unread takes
  the rows' unread ink. An unnamed room of four or more is
  "Chief of Staff & 3 others" (`rooms::room_name`). Mute stops the unread count. Deleting a room removes its
  thread and never an agent; deleting an agent takes it out of its rooms
  (and as lead); a room left with fewer than two says so above the composer
  ("Only Finance is left in this room", Delete room / Add members), and with
  none it can't be sent to. "Stop replies here" (`agents_room_stop`) drops only what
  was asked in the room and stops a turn answering there; anything said to
  the agent elsewhere stays queued.
- **Search** scans room threads too; a room hit opens the room. A room line
  is found once, in its room, not again in the member's log.
- **Phone.** Rooms list and room chat (read, send with @mentions and
  @everyone, Who should answer?) for apps that say `hello.features: ["rooms"]`;
  older phones see no rooms, no room-only lines and no room-only search hits;
  a member's line said in a room is a hit in that agent's chat there
  (`wire::search_for_app`, docs/mobile.md).
- **Composer.** As in a 1:1 chat: paperclip, paste and drop for files,
  dictation, and the send button turns into Stop ("Stop replies here")
  while members are replying and nothing is typed. Files are saved into the
  first member's home and copied to every other member's under the same
  `attachments/<message id>/` path, so the room (desk and phone) shows them
  through any member; each asked member is told where they are in its own
  home. A member added later (the room's settings) is given
  a copy of every file already in the thread (the user's attachments and
  members' shared files) when it joins (`rooms::copy_files_to`): the same
  `attachments/<message id>/` path in its own home, copied from any home that
  still has it, never through a symlink, and all or nothing: if a copy fails,
  what it copied is removed and the member change is refused, so the room is
  as it was. A file sent while that copy runs is picked up by a second pass.
  Copying was chosen over a read path to a shared folder: each agent keeps
  reading only its own home, and the room keeps showing files through any
  member. Every member's turn in a room lists the files with each line it is
  shown, where they are in its own home. The startup sweep keeps those copies
  (`rooms::any_log_mentions`), since a member's own log never mentions them.
  A member's @mention of another member is tinted in that member's colour
  (whole names, as `rooms::mentioned_in` matches them). Under your message,
  "To everyone" when every member was asked, else "To Finance and Ops". The
  mention menu's @everyone is a group glyph, never initials, and the foot
  line stays empty while the menu is open. A stopped or cut-off member is one
  centred line with its name in its colour, whoever wrote the note.
- **What's in flight** knows rooms: a card or reply said in a room says
  "in <room>" after the agent's name, the card is answered there, and the row
  opens the room. A card waiting in a room is read from the room's thread too.
- **Not built.** Quotes in a room composer; the phone sending files to a room; jumping to a
  search hit's exact line in a room; OS notifications for room replies (cards
  still notify, as the agent's); a user "leave" separate from delete (a room
  with one person in it has nothing to leave; "leave" is an agent leaving,
  via members). A round is per room, not per message: a chain from the
  previous message still running draws on the new one's 8, and rounds live
  in memory (a restart starts them at 0). The desk and the backend match
  @mentions by slightly different rules (the desk wants a space before `@`
  and ASCII word characters after the name). The phone's room view doesn't
  offer Keep / Discard or Ask for changes yet. No real agent turns were run
  in a room for this slice: the routing is unit-tested and the UI is
  harness-tested on fixtures.
