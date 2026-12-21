# The Chief manages the team (`src-tauri/src/agents/admin.rs`)

**Admin agents were removed** (17 Dec 2026). No agent answers another
agent's cards any more: every card waits for the user in the asking agent's
chat, or is answered by what the user's independence level and rules cover.
The per-agent switch (`admin` on the registry entry) stays on disk, unread;
`admin::is_admin` is now "is the Chief of Staff". The tools that answered for
others (`team_requests`, `answer_request`, `bring_to_user`) answer one line
through `mcp::retired`; the switch in the agent editor, Settings → Independence
→ Admins and Admin activity, the admin prompt section and the Chief's one-time
"I can now handle your team's requests" line are gone. An older phone's
`agents.setAdmin` is refused in one line ("Admin agents are no longer
available"). `admin-activity.jsonl` is left on disk, never read or written.

**What the Chief alone does** (the tools are served only to the Chief, and
checked again on every call; never in a turn answering outside text):

- `pause_agent` / `resume_agent`: stop what it's doing and pause its routines
  (marked `pausedByAdmin`, so resume starts only those). Not the Chief.
- Another agent's routines (`schedule_check_in` & co. with `agent`), and
  `read_agent`.
- `delete_agent`: a **soft delete**. The agent leaves the team at once; its
  registry entry (whole) and home move to `recently-deleted/`, restorable from
  Settings → Independence → Recently deleted for 30 days (`agents_restore`, which
  adds " (restored)" if the name was taken). Its secrets, connections and copy
  are kept until it's purged (`purge_expired`, when that list is read). It
  leaves its rooms. The user's own Delete is unchanged.

Each leaves a line in both chats, naming the other.

**Batches left from before.** A "3 things only you can decide:" message an
admin brought before the removal (`AgentMessage.decide`) still shows, each
card answerable in place for the agent that asked (desk and phone
`DecideCards`), refreshed from its own chat on read (`admin::apply`; harness
`agents-admin-batch`).

**Plain words on every card.** A permission card leads with what it does and
why, from the tool and its input (`summary_for`: "Look inside your KiteExport
folder — to see if the download finished"), with the raw command behind
Details, on the desk, the review panel, the requests bar's line and the
phone. The why is the command's `description` (agents are told to always give
one) or the engine's own reason. Cards made before this get their line when
read (`admin::apply`). `classify_in` (what counts as local work, Bold's own
classifier with the asking agent's context) is still used by hand-offs and
routine steps.
