# Agents

Persistent, named agents you chat with, the way Grok Bot works on desktop, but
every agent runs on Claude Code, Codex or OpenCode on your own Mac. One of them, the **Chief
of Staff**, manages the rest: it creates agents, briefs them, delegates to them,
keeps track of what they're doing, and deletes them when you say so. You can
talk only to the Chief and let it run everything else.

Agents is a mode, not a page. The **Agents | Projects** toggle at the top of
the sidebar (⌘⇧A, or ⌘K → Switch to Agents) turns the whole window into the
chat app: agent list on the left, one conversation on the right. Switching
back returns to wherever you were on the Projects side (the dashboard or the
open project); switching in returns to the last
conversation. While Projects is showing, an amber badge on the
Agents segment says an agent needs your OK or has news, and its tooltip says
which. New agent is ⌘N, the row at the foot of the agent list, or ⌘K. In the
collapsed rail the toggle is two stacked icons; below the compact breakpoint
it is an icon pair at the top bar's leading edge.

Agents is the primary view: the app opens on it (a project window opens its
workspace instead), and onboarding ends there. A new Chief's chat opens on its
greeting, `prompts::CHIEF_GREETING`, appended by `ensure_main` when it creates
the Chief: what it can do (create agents, delegate, approvals, projects, the
phone) and a question. It is stored, not generated, so nothing runs on the
user's plan until they reply, and `CHIEF_INSTRUCTIONS` tells the Chief it said
it. Under it the Chief asks whether the user already has agents somewhere
else (Grok, ChatGPT, Claude, Somewhere else, or "I'm starting fresh"); once
that is answered, four starters sit under it until the user's first message
(see "A first real result", below); while the greeting is all there is, it and the
starters sit in the middle of the page as an empty state (`data-greeting` on
the message column), not at the foot of an empty screen.

In Agents mode the sidebar's top row is the toggle (Home belongs to the
Projects side). **What's in flight** — the one name for
the cross-agent overview — is reached from the bell beside the sidebar toggle,
named **Needs you** and counting only while an agent waits on you (a request, or
a turn that didn't finish; the same set ⌘J visits; see "Needs you: one place per
surface"), and from ⌘K. A usage limit is not waiting on you — it refills by
itself — so it isn't counted: What's in
flight lists it under **Paused**, and in a chat it is a quiet centred line
with "Retry at 4:45 AM" (and a quiet "Try now", since the limit may have
lifted early), not a tinted box. There is no
icon for it: an unlabeled one was three names for one place. Its foot has the Phone row (the companion
app: "Pair your phone", or which phone is connected); remote access, for driving the app
from another assistant, appears there only while it is on and is otherwise
reached from the Phone panel's last line or ⌘K. In a project's workspace
sidebar, agents bound to that project are listed under **Agents**, above
**Terminals** and **Dev server**; clicking one opens its chat.

## Where each part is

One file per part, in `docs/agents/`. Read the one for the code you are changing.
A comment that says `docs/agents.md, "Approvals"` means the file of that name.

- [A first real result, and ready-made agents (`agents/templates.rs`)](agents/a-first-real-result-and-ready-made-agents.md)
- [What an agent is](agents/what-an-agent-is.md)
- [How a turn runs (`src-tauri/src/agents/runner.rs`)](agents/how-a-turn-runs.md)
- [Tools agents get (`src-tauri/src/agents/mcp.rs`)](agents/tools-agents-get.md)
- [Working on projects (`src-tauri/src/agents/sessions.rs`)](agents/working-on-projects.md)
- [What an agent can do (`src-tauri/src/agents/capabilities.rs`)](agents/what-an-agent-can-do.md)
- [Lines, cards and bars (`components/agents/AgentCard.tsx`)](agents/lines-cards-and-bars.md)
- [Independence: how much agents do on their own](agents/independence.md)
- [Approvals](agents/approvals.md)
- [Each agent's independence (`src-tauri/src/agents/on_its_own.rs`)](agents/each-agent-s-independence.md)
- [The Chief manages the team (`src-tauri/src/agents/admin.rs`)](agents/the-chief-manages-the-team.md)
- [Secrets (`src-tauri/src/agents/secrets.rs`)](agents/secrets.md)
- [Logins (`agents/logins.rs`, `agents/connections.rs`, `agents/oauth.rs`)](agents/logins.md)
- [Steering a working agent](agents/steering-a-working-agent.md)
- [Take over (removed)](agents/take-over.md)
- [Notifications (`src-tauri/src/agents/notify.rs`)](agents/notifications.md)
- [Skills (`src-tauri/src/agents/skills_learn.rs`)](agents/skills.md)
- [Memory you can see (`src-tauri/src/agents/memory.rs`)](agents/memory-you-can-see.md)
- [Import from Grok Bot (or any connected assistant)](agents/import-from-grok-bot-or-any-connected-assistant.md)
- [Check-ins and routines (`src-tauri/src/agents/schedule.rs`)](agents/check-ins-and-routines.md)
- [Slack trigger (removed, 17 Dec 2026)](agents/slack-trigger.md)
- [Usage before the wall (`agents/usage.rs`, `agents/quota.rs`)](agents/usage-before-the-wall.md)
- [Usage wallets (`agents/wallet.rs`)](agents/usage-wallets.md)
- [Usage awareness (`agents/inventory.rs`, `agents/forecast.rs`, `agents/usage_plan.rs`)](agents/usage-awareness.md)
- [A routines cap per agent (`agents/routine_cap.rs`)](agents/a-routines-cap-per-agent.md)
- [Apps agents can use (`src-tauri/src/agents/apps.rs`)](agents/apps-agents-can-use.md)
- [Low power (`src-tauri/src/power.rs`, `lib/appActivity.ts`)](agents/low-power.md)
- [When the Mac sleeps, a window closes, or the app quits](agents/when-the-mac-sleeps-a-window-closes-or-the-app-q.md)
- [Menu bar, quit guard and quick entry (`agents/tray.rs`, `agents/quick_entry.rs`)](agents/menu-bar-quit-guard-and-quick-entry.md)
- [Engines: Claude Code, Codex or OpenCode (`agents/engine.rs`, `agents/codex_app.rs`, `agents/codex.rs`, `agents/opencode.rs`)](agents/engines.md)
- [Search, model and usage](agents/search-model-and-usage.md)
- [What each agent can do (`agents/policy.rs`, `agents/policy_card.rs`)](agents/what-each-agent-can-do.md)
- [Access](agents/access.md)
- [Attachments and quoting (`src-tauri/src/agents/attachments.rs`)](agents/attachments-and-quoting.md)
- [@mentions and What's in flight](agents/mentions-and-what-s-in-flight.md)
- [Rooms (`src-tauri/src/agents/rooms.rs`)](agents/rooms.md)
- [Files back from agents (`src-tauri/src/agents/files.rs`)](agents/files-back-from-agents.md)
- [Blocks: the right UI at the right moment (`src-tauri/src/agents/blocks.rs`)](agents/blocks.md)
- [A living page per conversation (`src-tauri/src/agents/page.rs`)](agents/a-living-page-per-conversation.md)
- [Result cards (`src-tauri/src/agents/results.rs`)](agents/result-cards.md)
- [Agents that work in a project (`src-tauri/src/agents/project.rs`)](agents/agents-that-work-in-a-project.md)
- [Preview beside the chat, and Test it (`src-tauri/src/agents/preview_test.rs`)](agents/preview-beside-the-chat-and-test-it.md)
- [Showing the work (`agents/narration.rs`, `agents/local_links.rs`, `agents/dev_servers.rs`)](agents/showing-the-work.md)
- [The Chief's audit trail and live hand-offs](agents/the-chief-s-audit-trail-and-live-hand-offs.md)
- [Disk space (`agents/disk.rs`)](agents/disk-space.md)
- [Task lists and the Chief as manager (`agents/tasks.rs`)](agents/task-lists-and-the-chief-as-manager.md)
- [Missions (removed 17 Dec 2026)](agents/missions.md)
- [Known limits / next](agents/known-limits-next.md)
- [Testing](agents/testing.md)
- [Mogbot for Chrome is the only browser route (1.0.23 access work)](agents/mogbot-for-chrome-is-the-only-browser-route.md)
- [Draft cards (sends as the user)](agents/draft-cards.md)
- [The working indicator](agents/the-working-indicator.md)
