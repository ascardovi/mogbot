# Missions (removed 17 Dec 2026)

Missions (a goal with criteria and a share of the user's usage, judged by
another engine) were cut. Nothing on disk is deleted: `missions.json` stays
beside the registry and is no longer read. The `mission` tool answers one line
saying so (`mcp::retired`). Older phones still call `agents.missions` (an empty
list) and `agents.missions.act` / `agents.missions.setup` (refused: "Missions
are no longer available."); the protocol keeps the types, marked deprecated.
