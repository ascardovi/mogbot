# Steering a working agent

Sending mid-turn queues the message for the next turn (default). The newest
queued bubble says "Queued, sends when <agent> finishes" with **Interrupt and
send now**, and the working indicator sits above the run of queued messages
at the end (what it's doing now, then what's waiting); ⌘↵ in the composer sends and interrupts at once. A message is
queued when it was sent after the turn in progress began (`isQueued`: its `ts`
is after `status.since`). `agents_interrupt` cancels the turn without dropping
the queue (Stop drops it). The desk's **Send now** names its message
(`message_id`): that chat's own waiting messages up to it go to the front of
the queue in order, so the turn that follows answers it even when another
chat's message was ahead, and a target that no longer waits (already read,
gone, a routine's or outside text) stops nothing and the click says so. The
phone sends no id and interrupts for the queue as it stands. In both cases the cut-off reply is kept as `stopped`, a note
"Interrupted to read your new message" is recorded, and the next turn's prompt
opens with `prompts::interrupted`: what it was working on, its last step, and
that the work already done stands. A card the interrupted turn was waiting on
stays live, with the usual late-Allow behaviour.

Where the engine takes input mid-turn (Claude Code's stdin, Codex's
`turn/steer`; `runner/steer.rs`) the message is handed to the turn too, and
leaves the queue only once the engine read it. Claude Code says when
(`command_lifecycle` `started`); Codex doesn't, so a steer counts as read only
when Codex answered that it took it and the turn then ended on its own. A
Codex turn cut off first (Interrupt and send now, Stop, Pause) leaves it
queued for the next turn, and one Codex refused (it came as the turn ended)
waits too: answered twice beats never answered. Before 17 Dec a steer counted
as read the moment it was sent, so Interrupt and send now on Codex dropped
the very message it interrupted for.

Esc in an empty composer stops a working agent only when pressed twice within
1.5s: the first shows "Esc again to stop <agent>" where the hint goes, so a
reflexive Esc never drops a turn. ⌘K also lists "Stop <agent>" for every agent
that isn't idle (with a confirm), Allow / Deny for the oldest card waiting on
you, "Next agent that needs you" (⌘J: a card, or a turn that didn't finish;
the sidebar bell's tooltip says ⌘J too), and the open agent's own actions,
everything in its … menu by name: Edit, Pin / Unpin, Mute / Unmute, Hide /
Show, Mark as unread, Start fresh, Open <agent>'s project (when it works in
one) and Delete (with the same confirm). The … menu holds actions only, in
short groups with Delete last on its own; the agent's model, effort, account
and routines model are settings, in the header's **Model** menu (and Edit
agent → Advanced). Every portalled menu stays inside the window: it opens on
the side with room and scrolls inside rather than running off the edge
(`fitMenu` in `primitives/Dropdown.tsx`). The stop control is a square glyph,
"Stop (Esc twice)".

**Activity, in words** (`plainActivity`). The engine's activity line
("Editing PricingTable.tsx", "$ npm test", "Reading …/src/App.tsx") is shown
as a person would say it — "Working on the pricing table", "Running a
command", "Reading the app" — in the header, the sidebar, the working
indicator, delegation lines and What's in flight. A line that's already plain
("Drafting the reminders") is left alone; only file names, paths, commands
and URLs are put into words.
