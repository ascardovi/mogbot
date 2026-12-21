# Memory you can see (`src-tauri/src/agents/memory.rs`)

The agent editor has two tabs, Agent and Memory. Memory lists the `## Memory`
section of the agent's CLAUDE.md as entries (each top-level list item or
paragraph; a `### Imported from …` heading groups what came with an import),
with add, edit and delete applied at once and Undo in a toast. Nothing is
re-rendered: a change splices only that entry's lines, so the instructions,
the agent's own formatting, code fences, CRLF and the rest stay byte for
byte. An edit or delete names the entry by position and its text as shown;
if the agent rewrote it meanwhile, the change is refused and the list reloads.
Deleting returns the exact lines removed, which Undo puts back.

**Remember this** (hover a message): Claude Code on Haiku turns the message
into one line (`--tools "" --strict-mcp-config --no-session-persistence`,
45 s at most; the message's opening if that can't run), shown in a small
dialog to edit before it's added. Cmd+K → "Edit what <agent> remembers…" opens
the tab.
