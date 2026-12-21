# Take over (removed)

Driving an agent's own session by hand in a terminal (Take over / Hand back)
was removed on 17 Dec 2026, with its commands (`agents_take_over`,
`agents_hand_back`), the runner's `driven` claim and its menu, ⌘K and chat
entry points. A `<home>/takeover.json` left by an older build is cleared at
launch (`runner/recovery.rs`): the CLI is stopped if it outlived the app and
is still that CLI, the file is removed, and the chat says the take-over
ended. The overview no longer carries `takeover`; the phone keeps reading it
(deprecated) for an older Mac. Old chat lines marked `takeover: true` still
render as notes. To sign an account in to an MCP server, open a terminal on
that account and use `/mcp`.
