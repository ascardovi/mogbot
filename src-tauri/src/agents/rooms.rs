//! Rooms were removed (17 Dec 2026): one thread shared by several agents.
//! What is left is only so nothing a user had is lost or breaks:
//!
//! - Room threads stay on disk where they were ([`rooms_root`]: `rooms.json`
//!   and `<room-id>/messages.jsonl`), unread; Settings → Advanced names the
//!   folder.
//! - A member's own chat keeps its lines said in a room (tagged with the
//!   room's id, `AgentMessage::room`), folded as before.
//! - A room ask an older build left queued in an agent's inbox is dropped
//!   with a log line when it is read back (`runner::inbox`), never run.
//! - The room tools answer one line (`mcp::retired`), and an older phone's
//!   room requests an empty list or a one-line refusal (`companion::router`).

use crate::errors::CommandError;
use std::path::PathBuf;

/// The line older phones and the retired tools are told.
pub const REMOVED: &str = "Rooms were removed: message the teammate directly with message_agent.";

/// Where room threads were kept, beside the agents.
pub fn rooms_root() -> Result<PathBuf, CommandError> {
    Ok(crate::agents::store::agents_root()?.join("rooms"))
}

/// The folder, when it holds anything (Settings → Advanced's one line).
pub fn kept_folder() -> Option<PathBuf> {
    let root = rooms_root().ok()?;
    let has_any = std::fs::read_dir(&root).ok()?.next().is_some();
    has_any.then_some(root)
}

/// Whether any kept room thread mentions `needle` (an attachment folder's
/// name): the startup sweep keeps a member's copy of files sent in a room,
/// which its own log never mentions, as long as the thread is kept.
pub fn any_log_mentions(needle: &str) -> bool {
    let Ok(entries) =
        rooms_root().and_then(|r| std::fs::read_dir(r).map_err(crate::agents::err_io))
    else {
        return false;
    };
    entries.flatten().any(|e| {
        // Lossy: one torn byte mustn't make a room's files look unreferenced.
        crate::agents::store::read_text(&e.path().join("messages.jsonl"))
            .is_ok_and(|log| log.contains(needle))
    })
}
