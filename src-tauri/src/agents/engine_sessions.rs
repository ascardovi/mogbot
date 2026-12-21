//! Where each engine keeps its conversations on disk, and how one is found
//! and copied between the folders of two accounts.
//!
//! Claude Code: `projects/<folder>/<session>.jsonl`. Codex:
//! `sessions/YYYY/MM/DD/rollout-<time>-<thread>.jsonl`. OpenCode: one
//! database, so nothing to carry. `wallet` decides which accounts; only this
//! file knows the layouts, so a new engine is a new arm here.

use std::path::{Path, PathBuf};

use super::engine::Engine;

/// Copy the newest `session` among `roots` into `target`, unless it already
/// has it. True when one was copied.
pub fn carry(
    engine: Engine,
    roots: &[PathBuf],
    target: &Path,
    session: &str,
) -> std::io::Result<bool> {
    match engine {
        Engine::Claude => carry_claude(roots, target, session),
        Engine::Codex => carry_codex(roots, target, session),
        Engine::OpenCode => Ok(false),
    }
}

/// Every session in `from` carried into `into` where it is newer there.
pub fn keep_sessions(engine: Engine, from: &Path, into: &Path) -> usize {
    let roots = [from.to_path_buf(), into.to_path_buf()];
    let mut ids: Vec<String> = Vec::new();
    match engine {
        // One store, in OpenCode's own database: nothing to carry.
        Engine::OpenCode => return 0,
        Engine::Claude => {
            for dir in std::fs::read_dir(from.join("projects"))
                .into_iter()
                .flatten()
                .flatten()
            {
                for file in std::fs::read_dir(dir.path())
                    .into_iter()
                    .flatten()
                    .flatten()
                {
                    let name = file.file_name().to_string_lossy().into_owned();
                    if let Some(id) = name.strip_suffix(".jsonl") {
                        ids.push(id.to_string());
                    }
                }
            }
        }
        Engine::Codex => {
            let mut dirs = vec![(from.join("sessions"), 0)];
            while let Some((dir, depth)) = dirs.pop() {
                for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
                    let path = entry.path();
                    let name = entry.file_name().to_string_lossy().into_owned();
                    if path.is_dir() && depth < 4 {
                        dirs.push((path, depth + 1));
                    } else if let Some(stem) = name.strip_suffix(".jsonl") {
                        if let Some(id) = rollout_session(stem) {
                            ids.push(id.to_string());
                        }
                    }
                }
            }
        }
    }
    ids.sort();
    ids.dedup();
    ids.iter()
        .filter(|id| valid_session(id))
        .filter(|id| carry(engine, &roots, into, id).unwrap_or(false))
        .count()
}

/// The session in a Codex file name's stem, `rollout-<time>-<uuid>`: its
/// last 36 bytes. Any file can sit in that folder, so a name where that cut
/// lands inside a character (`rollout-日本…`) is no session, never a panic.
pub(super) fn rollout_session(stem: &str) -> Option<&str> {
    if !stem.starts_with("rollout-") || stem.len() <= 36 {
        return None;
    }
    stem.get(stem.len() - 36..)
}

/// Whether `session` is on disk in any of `roots`.
pub fn session_in(roots: &[PathBuf], engine: Engine, session: &str) -> bool {
    if !valid_session(session) {
        return false;
    }
    match engine {
        // Its sessions live in its database (`opencode.db` and its
        // write-ahead log): there when the database names the id.
        Engine::OpenCode => roots.iter().any(|root| {
            ["opencode.db", "opencode.db-wal"].iter().any(|f| {
                std::fs::read(root.join(f)).is_ok_and(|bytes| {
                    bytes
                        .windows(session.len())
                        .any(|w| w == session.as_bytes())
                })
            })
        }),
        Engine::Claude => {
            let name = format!("{session}.jsonl");
            roots.iter().any(|root| {
                std::fs::read_dir(root.join("projects"))
                    .is_ok_and(|dirs| dirs.flatten().any(|d| d.path().join(&name).is_file()))
            })
        }
        Engine::Codex => {
            let suffix = format!("-{session}.jsonl");
            roots.iter().any(|root| {
                let mut dirs = vec![(root.join("sessions"), 0)];
                while let Some((dir, depth)) = dirs.pop() {
                    let Ok(entries) = std::fs::read_dir(&dir) else {
                        continue;
                    };
                    for entry in entries.flatten() {
                        let path = entry.path();
                        if path.is_dir() && depth < 4 {
                            dirs.push((path, depth + 1));
                        } else if path
                            .file_name()
                            .and_then(|n| n.to_str())
                            .is_some_and(|n| n.starts_with("rollout-") && n.ends_with(&suffix))
                        {
                            return true;
                        }
                    }
                }
                false
            })
        }
    }
}

/// Session and thread ids are uuids: nothing else is looked for on disk.
pub(super) fn valid_session(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

pub(super) fn modified(path: &Path) -> Option<std::time::SystemTime> {
    std::fs::metadata(path).and_then(|m| m.modified()).ok()
}

/// `<root>/projects/<folder>/<session>.jsonl` in every root; the newest is
/// copied into `target` under the same folder name (Claude Code's own name
/// for the working directory, so the same cwd finds it).
pub fn carry_claude(roots: &[PathBuf], target: &Path, session: &str) -> std::io::Result<bool> {
    let name = format!("{session}.jsonl");
    let mut found: Vec<(PathBuf, String)> = Vec::new();
    for root in roots {
        let Ok(dirs) = std::fs::read_dir(root.join("projects")) else {
            continue;
        };
        for dir in dirs.flatten() {
            let file = dir.path().join(&name);
            if file.is_file() {
                found.push((file, dir.file_name().to_string_lossy().into_owned()));
            }
        }
    }
    let Some((newest, folder_name)) = found.iter().max_by_key(|(p, _)| modified(p)).cloned() else {
        return Ok(false);
    };
    let dest_dir = target.join("projects").join(&folder_name);
    let dest = dest_dir.join(&name);
    if newest == dest || (dest.is_file() && modified(&dest) >= modified(&newest)) {
        return Ok(false);
    }
    super::store::ensure_private_dir(&dest_dir)?;
    copy_replacing(&newest, &dest)?;
    // Sub-agent transcripts and saved tool output live beside it.
    if let Some(side) = newest.parent().map(|p| p.join(session)) {
        if side.is_dir() {
            copy_dir(&side, &dest_dir.join(session))?;
        }
    }
    Ok(true)
}

/// `<home>/sessions/YYYY/MM/DD/rollout-…-<thread>.jsonl` in every home; the
/// newest is copied into `target` at the same place.
pub fn carry_codex(roots: &[PathBuf], target: &Path, thread: &str) -> std::io::Result<bool> {
    let suffix = format!("-{thread}.jsonl");
    let mut found: Vec<(PathBuf, PathBuf)> = Vec::new();
    for root in roots {
        let sessions = root.join("sessions");
        let mut dirs = vec![(sessions.clone(), 0)];
        while let Some((dir, depth)) = dirs.pop() {
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() && depth < 4 {
                    dirs.push((path, depth + 1));
                } else if path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("rollout-") && n.ends_with(&suffix))
                {
                    if let Ok(rel) = path.strip_prefix(&sessions) {
                        found.push((path.clone(), rel.to_path_buf()));
                    }
                }
            }
        }
    }
    let Some((newest, rel)) = found.iter().max_by_key(|(p, _)| modified(p)).cloned() else {
        return Ok(false);
    };
    let dest = target.join("sessions").join(&rel);
    if newest == dest || (dest.is_file() && modified(&dest) >= modified(&newest)) {
        return Ok(false);
    }
    if let Some(dir) = dest.parent() {
        super::store::ensure_private_dir(dir)?;
    }
    copy_replacing(&newest, &dest)?;
    Ok(true)
}

/// Copy keeping the source's modified time, so "newest" stays comparable.
/// A copy that can't finish (a full disk) leaves nothing beside `to`: a
/// conversation is often megabytes, and a stray part of one only fills the
/// disk further. Each copy is written under a name of its own, so two
/// agents carrying the same conversation can't truncate each other's.
pub(super) fn copy_replacing(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut tmp = to.as_os_str().to_owned();
    tmp.push(format!(".{}.carry", super::store::new_id()));
    let tmp = PathBuf::from(tmp);
    let copied = copy_into(from, &tmp).and_then(|()| std::fs::rename(&tmp, to));
    if copied.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    copied
}

fn copy_into(from: &Path, tmp: &Path) -> std::io::Result<()> {
    std::fs::copy(from, tmp)?;
    // A conversation is the user's own: readable by them only, whatever
    // the source's mode was.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(tmp, std::fs::Permissions::from_mode(0o600))?;
    }
    if let Some(at) = modified(from) {
        if let Ok(f) = std::fs::File::options().write(true).open(tmp) {
            let _ = f.set_modified(at);
        }
    }
    Ok(())
}

pub(super) fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    super::store::ensure_private_dir(to)?;
    for entry in std::fs::read_dir(from)?.flatten() {
        let path = entry.path();
        let dest = to.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_dir(&path, &dest)?;
        } else if kind.is_file() {
            copy_replacing(&path, &dest)?;
        }
    }
    Ok(())
}
