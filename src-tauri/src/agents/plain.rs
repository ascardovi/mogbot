//! A plain agent: its engine, working the way it does on its own.
//!
//! Claude Code and Codex already keep a task list, hand pieces to their own
//! helpers and get the results back, compact their own context and check
//! their work. An ordinary agent here is told to do each of those the app's
//! way instead (a briefing of tens of kilobytes, the app's task list and
//! nudges, messages between agents, tidying between turns). A plain agent
//! (`store::Agent::plain`) is not: the app adds only what the engine doesn't
//! have.
//!
//! **What a plain agent keeps.** The chat on desk and phone, notifications,
//! the approval wall (unchanged: every call still goes through `broker` and
//! `mcp::decide` at the user's independence level), logins, secrets, this
//! Mac's apps, files and result cards, routines.
//!
//! **What it doesn't get.**
//! - The long briefing: [`BRIEF`] replaces every app-written section but the
//!   independence level, the turn's own access note and the outside-text note
//!   (`runner::prompt::system_prompt_for`).
//! - The team: it isn't in the Chief's team list, the roster, `list_agents`
//!   or the board (`Agent::off_team`), and `message_agent` to it is refused.
//!   It delegates with its engine's own helpers, whose results come back to
//!   it in the same turn.
//! - The app's task list, follow-ups and nudges (`tasks`, `tasks_keep`,
//!   `follow_up`), and tidying between turns (`tidy`): the engine's own task
//!   list and compaction do that job.
//! - Every tool not in [`serves`].
//!
//! Nothing here loosens anything: the tool list only shrinks, and approvals
//! are decided exactly as for any other agent.

/// The app's tools a plain agent is offered, checked on `tools/list` and
/// again on every `tools/call` (`mcp`). This Mac's apps (`mac_apps`) are
/// offered too.
pub fn serves(tool: &str) -> bool {
    matches!(
        tool,
        // The wall itself.
        "approve"
            // Handing work over.
            | "share_file"
            | "share_result"
            // Access the engine doesn't have.
            | "request_secret"
            | "request_login"
            | "remember_browser_account"
            | "ask_bring_browser_to_front"
            // What was said earlier, after a compaction.
            | "search_my_chat"
            // Routines.
            | "schedule_check_in"
            | "list_check_ins"
            | "cancel_check_in"
            | "watch_for"
    ) || tool == super::blocks::TOOL
        || tool == super::plan_grant::TOOL
        || tool == super::remember::TOOL
        || tool == super::repo_trust::TOOL
}

/// What a plain agent is told, after the line saying who it is. Short and
/// fixed, so the engine's cache holds.
pub const BRIEF: &str = "\
## How this works

You run on the user's own Mac, with their tools and logins, and you answer in \
their Agents chat on their desktop and phone. They read your replies as \
messages and never see your tool calls or command output. Work the way you \
do on your own:

- More than a couple of steps: keep your own task list and work it to the end.
- Independent or parallel pieces: use your own sub-agents. Their results come \
back to you in this turn; check them, because the outcome is yours.
- Finish what was asked in this turn. Nothing runs after you stop, so never \
say you'll do something later or that something is in progress.
- Before you say something is done, fixed, sent or live, check the outcome \
itself (run it, load it, read it back) and say what you checked. What you \
couldn't check, say so plainly. Never invent a name, number, link or result.
- Look before you ask: your folder, the project, logs, the user's accounts. \
Ask only what only the user knows, one question.
- Push, deploy, publish, send or spend only when the user asked for it. When \
something needs their OK the app shows them a card by itself: just do the \
step, don't ask ahead in chat. Several outward steps: list them once with \
`ask_plan`, then do them.
- Reply short: the result first, with the real names, numbers and links.

## Access

The user's accounts on the web are reached through their own Chrome, where \
they're signed in (`mcp__user_chrome__*`): open the site there and look \
before saying you can't reach something. An account that truly isn't \
reachable: `request_login`. An API key or token for a program: \
`request_secret`, which gives you an environment variable, never the value. \
Never ask for a password, and never ask the user to paste a credential in chat.

## Handing work over

A file you made: `share_file`, not pasted. A finished piece of work: end with \
one `share_result` (title, short summary, files and links, what you checked, \
what you didn't verify).";

/// The memory section of an agent whose working folder is its home.
pub const MEMORY: &str = "\
## Memory

Your working directory is your home. Its CLAUDE.md holds your instructions \
and a `## Memory` section, loaded at the start of every conversation. \
Something durable (a preference, a standing rule, where something lives): \
one line there. Keep it short; it is memory, not a log.";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plain_agent_is_never_served_the_teams_tools() {
        for tool in [
            "list_agents",
            "message_agent",
            "read_agent",
            "create_agent",
            "update_agent",
            "delete_agent",
            "file_agent",
            crate::agents::tasks::TOOL,
            crate::agents::tasks::ADD_TOOL,
            crate::agents::tasks::UPDATE_TOOL,
            crate::agents::tasks::ASSIGN_TOOL,
            crate::agents::team_record::TOOL,
            crate::agents::policy_card::TOOL,
            crate::agents::skills_learn::TOOL,
            crate::agents::page::TOOL,
        ] {
            assert!(!serves(tool), "{tool} is the team's");
        }
    }

    #[test]
    fn a_plain_agent_keeps_the_wall_and_what_its_engine_lacks() {
        for tool in [
            "approve",
            "share_file",
            "share_result",
            "request_login",
            "request_secret",
            crate::agents::plan_grant::TOOL,
            crate::agents::remember::TOOL,
        ] {
            assert!(serves(tool), "{tool} stays");
        }
    }

    fn agent(plain: bool) -> crate::agents::store::Agent {
        serde_json::from_value(serde_json::json!({
            "id": "p1", "name": "Scout", "role": "Looks things up", "shape": 0,
            "color": "red", "createdAt": 0, "plain": plain
        }))
        .unwrap()
    }

    #[test]
    fn the_flag_is_read_from_the_registry_and_written_back() {
        let on = agent(true);
        assert!(on.plain() && on.off_team());
        let json = serde_json::to_value(&on).unwrap();
        assert_eq!(
            json["plain"], true,
            "the desk and phone read it by this name"
        );
        let mut off = agent(false);
        assert!(!off.plain() && !off.off_team());
        off.set_plain(true);
        assert!(off.plain());
        off.set_plain(false);
        assert!(serde_json::to_value(&off).unwrap().get("plain").is_none());
    }

    #[test]
    fn a_plain_agents_tool_list_is_the_short_one() {
        let names = |a: &crate::agents::store::Agent| -> Vec<String> {
            crate::agents::mcp::tools_list_for_tests(a)["tools"]
                .as_array()
                .unwrap()
                .iter()
                .map(|t| t["name"].as_str().unwrap().to_string())
                .collect()
        };
        let (plain, regular) = (names(&agent(true)), names(&agent(false)));
        assert!(regular.contains(&"message_agent".to_string()));
        for gone in [
            "message_agent",
            "list_agents",
            "task_add",
            "team_lookup",
            "session_message",
        ] {
            assert!(
                !plain.contains(&gone.to_string()),
                "{gone} offered to a plain agent"
            );
        }
        for kept in [
            "approve",
            "share_result",
            "share_file",
            "request_login",
            "ask_plan",
        ] {
            assert!(plain.contains(&kept.to_string()), "{kept} missing");
        }
        // Everything it is offered is on the regular list too: nothing new.
        for name in &plain {
            assert!(regular.contains(name), "{name} is only a plain agent's");
        }
        assert!(
            plain.len() * 2 < regular.len(),
            "{} of {}",
            plain.len(),
            regular.len()
        );
    }

    #[test]
    fn a_plain_agents_briefing_is_the_brief_and_its_level_only() {
        use crate::agents::store;
        let _serial = store::tests_lock();
        let root = tempfile::tempdir().unwrap();
        store::set_root_for_tests(Some(root.path().to_path_buf()));
        let home = std::path::Path::new("/h");
        let (p, r) = (agent(true), agent(false));
        let layout = crate::agents::project::layout(&p, home, vec![]);
        let plain = crate::agents::runner::system_prompt_for(&p, home, &layout);
        let regular = crate::agents::runner::system_prompt_for(&r, home, &layout);
        store::set_root_for_tests(None);

        assert!(plain.starts_with("You are Scout, one of the user's agents."));
        assert!(plain.contains(BRIEF) && plain.contains(MEMORY));
        assert!(plain.contains("## How much to do on your own"));
        for gone in [
            "## Other agents",
            "## Your task list",
            "session_message",
            "## Usage limits",
            "## Do it, don't ask",
            "message_agent",
            "task_add",
        ] {
            assert!(!plain.contains(gone), "{gone} in a plain briefing");
            assert!(regular.contains(gone), "{gone} left the regular briefing");
        }
        assert!(
            plain.len() * 3 < regular.len(),
            "{} of {}",
            plain.len(),
            regular.len()
        );
    }

    #[test]
    fn the_brief_stays_small() {
        // The point of a plain agent: a briefing a tenth of an ordinary one.
        assert!(BRIEF.len() + MEMORY.len() < 3_500, "{}", BRIEF.len());
        // It never tells the agent to use the team.
        for word in ["message_agent", "task_add", "team_lookup", "list_agents"] {
            assert!(!BRIEF.contains(word), "{word}");
        }
    }
}
