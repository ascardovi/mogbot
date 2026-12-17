//! `handoffs.jsonl`: what an agent asked a teammate and stopped waiting for.
//!
//! One file per asker, in its home. A line is written by the runner (never by
//! a model) when a `message_agent` call stops waiting without the answer (the
//! window passed, the user wrote, the turn was stopped), and settled by the
//! teammate's turn that answers it, however that turn ends. Append-only, so a
//! restart loses nothing: an open hand-off stays open until the teammate's
//! turn ends, which the inbox carries across a restart.
//!
//! It is what the sidebar's "Working on X for {asker}", the phone's open
//! asks and the end of the day read, in place of the old task list.

use crate::agents::store::{self, AgentRef};
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;

pub const FILE: &str = "handoffs.jsonl";

/// How long a settled hand-off is kept before the file is trimmed.
const KEEP_SETTLED_MS: i64 = 7 * 24 * 60 * 60 * 1000;

/// One hand-off, folded from its lines.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Handoff {
    /// The request's inbox id (the call's id).
    pub id: String,
    /// Who asked (the file's owner).
    pub asker: AgentRef,
    /// Who has it.
    pub to: AgentRef,
    /// What was asked, its first line, short.
    pub what: String,
    pub at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settled_at: Option<i64>,
    /// "answered", "failed" or "stopped".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "line")]
enum Line {
    Open(Handoff),
    Settled {
        id: String,
        settled_at: i64,
        outcome: String,
    },
}

fn path(asker: &str) -> Option<PathBuf> {
    store::agent_home(asker).ok().map(|h| h.join(FILE))
}

/// What was asked, as the sidebar shows it: its first line, at most 80 characters.
pub fn short(what: &str) -> String {
    let first = what.trim().lines().next().unwrap_or("").trim();
    let mut out: String = first.chars().take(80).collect();
    if first.chars().count() > 80 {
        out.push('…');
    }
    out
}

fn append(asker: &str, line: &Line) {
    let Some(p) = path(asker) else { return };
    let Ok(json) = serde_json::to_string(line) else {
        return;
    };
    let wrote = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&p)
        .and_then(|mut f| writeln!(f, "{json}"));
    if let Err(e) = wrote {
        tracing::warn!(asker, "[Agents] couldn't write a hand-off: {e}");
    }
}

/// `asker` stopped waiting on call `id` to `to`.
pub fn open(id: &str, asker: &AgentRef, to: &AgentRef, what: &str) {
    append(
        &asker.id,
        &Line::Open(Handoff {
            id: id.to_string(),
            asker: asker.clone(),
            to: to.clone(),
            what: short(what),
            at: store::now_ms(),
            settled_at: None,
            outcome: None,
        }),
    );
}

/// The teammate's turn answering call `id` ended. A call that was never
/// written down (it was answered while waited on) settles nothing.
pub fn settle(asker: &str, id: &str, outcome: &str) {
    if !read(asker)
        .iter()
        .any(|h| h.id == id && h.settled_at.is_none())
    {
        return;
    }
    append(
        asker,
        &Line::Settled {
            id: id.to_string(),
            settled_at: store::now_ms(),
            outcome: outcome.to_string(),
        },
    );
    trim(asker);
}

/// Every hand-off of `asker`, oldest first, folded.
pub fn read(asker: &str) -> Vec<Handoff> {
    let Some(p) = path(asker) else {
        return Vec::new();
    };
    let Ok(text) = std::fs::read_to_string(&p) else {
        return Vec::new();
    };
    fold(&text)
}

fn fold(text: &str) -> Vec<Handoff> {
    let mut out: Vec<Handoff> = Vec::new();
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        match serde_json::from_str::<Line>(line) {
            Ok(Line::Open(h)) => {
                if !out.iter().any(|o| o.id == h.id) {
                    out.push(h);
                }
            }
            Ok(Line::Settled {
                id,
                settled_at,
                outcome,
            }) => {
                if let Some(h) = out.iter_mut().find(|h| h.id == id) {
                    h.settled_at = Some(settled_at);
                    h.outcome = Some(outcome);
                }
            }
            // A line this build can't read (a newer app's) is skipped.
            Err(_) => {}
        }
    }
    out
}

/// Drop hand-offs settled more than a week ago, once the file has grown.
fn trim(asker: &str) {
    let Some(p) = path(asker) else { return };
    let Ok(meta) = std::fs::metadata(&p) else {
        return;
    };
    if meta.len() < 64 * 1024 {
        return;
    }
    let cut = store::now_ms() - KEEP_SETTLED_MS;
    let kept: Vec<Handoff> = read(asker)
        .into_iter()
        .filter(|h| h.settled_at.is_none_or(|t| t > cut))
        .collect();
    let mut text = String::new();
    for h in kept {
        let settled = h.settled_at.zip(h.outcome.clone());
        let id = h.id.clone();
        let mut open = h;
        open.settled_at = None;
        open.outcome = None;
        if let Ok(j) = serde_json::to_string(&Line::Open(open)) {
            text.push_str(&j);
            text.push('\n');
        }
        if let Some((settled_at, outcome)) = settled {
            if let Ok(j) = serde_json::to_string(&Line::Settled {
                id,
                settled_at,
                outcome,
            }) {
                text.push_str(&j);
                text.push('\n');
            }
        }
    }
    store::write_atomic(&p, text.as_bytes()).or_log("a trimmed handoffs.jsonl");
}

use crate::agents::store::OrLog;

/// The hand-offs still open that `asker` is waiting on.
pub fn open_for(asker: &str) -> Vec<Handoff> {
    read(asker)
        .into_iter()
        .filter(|h| h.settled_at.is_none())
        .collect()
}

/// Every open hand-off across the team, from each agent's file.
pub fn open_all() -> Vec<Handoff> {
    store::list()
        .unwrap_or_default()
        .iter()
        .flat_map(|a| open_for(&a.id))
        .collect()
}

/// The open hand-offs `agent` has from teammates, newest first.
pub fn open_with(agent: &str) -> Vec<Handoff> {
    let mut all: Vec<Handoff> = open_all()
        .into_iter()
        .filter(|h| h.to.id == agent)
        .collect();
    all.sort_by_key(|h| std::cmp::Reverse(h.at));
    all
}

/// Hand-offs settled since `since` across the team (end of the day).
pub fn settled_since(since: i64) -> Vec<Handoff> {
    store::list()
        .unwrap_or_default()
        .iter()
        .flat_map(|a| read(&a.id))
        .filter(|h| h.settled_at.is_some_and(|t| t >= since))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(id: &str) -> AgentRef {
        AgentRef {
            id: id.into(),
            name: id.to_uppercase(),
        }
    }

    #[test]
    fn a_handoff_opens_settles_and_survives_a_reread() {
        let _serial = store::tests_lock();
        let root = tempfile::tempdir().unwrap();
        store::set_root_for_tests(Some(root.path().to_path_buf()));
        std::fs::create_dir_all(store::agent_home("a").unwrap()).unwrap();
        open("c1", &r("a"), &r("b"), "Check the build\nand more");
        open("c2", &r("a"), &r("c"), "Draft the post");
        settle("a", "c1", "answered");
        settle("a", "zz", "answered");
        let all = read("a");
        store::set_root_for_tests(None);
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].what, "Check the build");
        assert_eq!(all[0].outcome.as_deref(), Some("answered"));
        assert!(all[1].settled_at.is_none());
    }

    #[test]
    fn an_unreadable_line_is_skipped() {
        let text = "{\"line\":\"open\",\"id\":\"x\",\"asker\":{\"id\":\"a\",\"name\":\"A\"},\"to\":{\"id\":\"b\",\"name\":\"B\"},\"what\":\"w\",\"at\":1}\nnot json\n{\"line\":\"future\"}\n";
        let all = fold(text);
        assert_eq!(all.len(), 1);
    }
}
