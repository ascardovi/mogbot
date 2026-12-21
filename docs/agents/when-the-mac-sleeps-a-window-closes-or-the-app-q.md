# When the Mac sleeps, a window closes, or the app quits

Agents are not a service. Each turn is one `claude --print --resume <session>`
process that the app starts on this Mac and reads to the end, and the
check-in tick is a loop inside the app. So:

- **A window closes.** By default closing a window quits the app (the
  frontend's close handler calls `exit`), so it is the same as quitting. With
  **Keep running when closed** on (opt-in, macOS), the window is hidden
  instead (`close_to_background`) and nothing stops: agents, check-ins,
  terminals and dev servers in that window carry on. Hiding rather than
  destroying matters, because a destroyed main window runs the global cleanup
  that kills agent processes. Clicking the Dock icon brings hidden windows
  back (`RunEvent::Reopen`); so do a notification and opening that project.
- **The app quits** (⌘Q, or a close with the option off). The turn in progress ends with it: its Claude Code
  process is stopped on the way out (`cleanup_agent_processes`), and any that
  outlived a crash are cleaned up at the next launch. What the agent already
  did (files written, commands run) stands. Messages queued behind that turn
  are on disk (`inbox.json`) and are sent once when the app reopens, after a
  note naming them (see "Quitting mid-turn"). Nothing fires while the app is
  closed.
- **It reopens.** Every conversation is on disk and the next message resumes
  the same Claude Code session, so the agent still has its context. The
  interrupted turn is picked up once in its own session ("Picked up after
  the app restarted"), or ends on "Interrupted… Continue" (see "Durable
  turns"). The app's own confirmation cards left
  pending are marked expired (`store::expire_stale_approvals`); permission
  cards stay answerable, and a late Allow wakes the agent again. Missed
  check-ins follow the rules above: a one-time one fires once, late; a routine
  runs once, late, and doesn't backfill. A turn that panics is handled the
  same way as one the app quit during: what it had done is kept and it is
  picked up once in the same conversation; panicking again ends on an
  Interrupted line with Continue. What you were typing in a chat comes back
  as it was (`src/lib/chatRestore.ts`); the chat itself opens at its newest
  line, as every chat does.
- **The Mac sleeps.** Everything, the agent's process included, is frozen
  with it, and carries on when it wakes. If its connection dropped meanwhile
  the turn can end in an error, shown with Retry like any other. A turn that
  instead just goes quiet (a half-open connection, a stalled MCP server) is
  not left looking busy: after 10 minutes of wall-clock time with no output
  from the CLI and no tool call open, the working line says "No word from
  Claude Code for N min. It may be stuck; Stop it if it doesn't move on."
  (`runner::quiet_line`). It is not stopped for you; the 3-hour limit still
  applies. A check-in due during sleep is late, under the same rules.

Three things help, offered together (`get_stay_on` / `set_stay_on`), each read
back from the thing itself:

- **Keep this Mac awake** holds the same idle-sleep assertion remote access
  uses (`remote_access::power::start_keep_awake`, `caffeinate -i -s -m -w
  <pid>`), as a standing preference of its own (`AppState.keep_awake`, held
  again at launch). It dies with the app, `-s` only holds on mains power, and
  it can't stop a laptop sleeping when the lid closes (see remote access's
  lid-closed mode). Turning remote access off leaves it held if the user asked
  for it here.
- **Keep running when closed** (`AppState.keep_running_when_closed`) is
  opt-in because it changes what closing a window does for every project, not
  only Agents. Nobody who hasn't turned it on here sees any difference.
- **Open at login** is remote access's own login item
  (`remote_access::login_item`: the `<identifier>.reopen-at-login` LaunchAgent
  on macOS, the app's value in the Run key on Windows, an XDG autostart entry
  on Linux): one entry, so turning it on or off here shows in remote access's
  checklist too. Hidden in a dev build, which has no installed app to reopen.

They are offered in two quiet places only, and only once they matter: at the
foot of What's in flight while an agent is working or something is scheduled
(not on a new user's first screen, which is the Chief's hello), with a line
that says what happens ("Quitting the app stops them, and sleep pauses
them.", or with Keep running on, "Closing the
window keeps them going; quitting stops them, and sleep pauses them.") and one
line suggesting an always-on Mac, such as a Mac mini or a cloud Mac, for
round-the-clock agents; and as a "Keep this Mac awake" link after the one
sentence on where routines run (`ROUTINES_NEED_THE_MAC`, shared): the schedule
popover's footnote, and under the Chief's starters once one that sets up a
routine is picked (every idea but the one-off research and debate,
`ideaRepeats`). The phone says the same sentence under its routine sheet's
buttons and its Chief starters, without the link. Elsewhere than macOS the link
doesn't show.
