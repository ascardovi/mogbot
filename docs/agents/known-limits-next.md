# Known limits / next

- Three engines: Claude Code, Codex and OpenCode (see "Engines"). Another
  would slot in the same way: a command line and a mapping onto `stream::Step`.
- Search scans files on every query. Fine at one person's scale (tens of
  agents, thousands of lines); an index would be needed well past that.
- Turns at once are scaled to RAM (3–16, `agents::capacity`); the rest wait,
  shown as "Waiting for a free slot". An agent waiting on an approval card
  holds its slot until it is answered or the wait runs out.
- A scheduled run's retry lives on the registry, but the ticket matching it to
  its turn is in memory: a turn cut off by quitting is recorded as such, not
  retried.
- Nothing a turn starts outlives it. `claude --print` waits for any
  background task its Bash tool started (observed with 2.1), so a dev server
  left running would keep the agent "working" for hours; instead, a few
  seconds after the turn's result the tree is stopped. An agent can't leave a
  server running for you to look at.
- Check-ins and routines only fire while the app is open.
- Notification click-through is unverified in a signed build.
- After a restart, the interrupted turn is picked up once in its own session
  (never from scratch); messages queued behind it are sent once. Not
  verified against a real crash of a running Claude Code or Codex turn: the
  detection, the one pick-up and the saved progress are unit-tested only.
- Debug builds: `research/design-canvas` (not on main) disables the agent
  bridge under `debug_assertions`. Agents depends on it, so that branch needs
  an exception for the `/agents/` route before both land.
- Mobile: the import tool and remote access already put Agents within reach of
  a phone assistant. A native client would talk to the same commands.
