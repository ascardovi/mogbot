# What an agent can do (`src-tauri/src/agents/capabilities.rs`)

Turns run with `--chrome`. Each turn's `system/init` lists the session's
tools and MCP servers with their status; the runner keeps the last one on
the agent and builds one line per kind of capability (projects, the team,
Chrome, computer use, on this Mac, connectors, needs sign-in). The lines go
into the next turn's prompt ("What you can do here") and into the editor
("What <agent> can do"). Nothing is listed before the first turn.

Verified on Claude Code 2.1.318 in `--print`: Claude in Chrome loads with
`--chrome` and a tool call answered (extension connected); the user's MCP
servers load with their status; there is no computer-use server in a
headless turn, so it isn't claimed. Not verified: Chrome with the extension
disconnected (the line then says "Not connected" if Claude Code reports it
so), and a Chrome call going through an approval card in the running app.
`cargo test --lib agents::capabilities -- --ignored` repeats the headless
check.
