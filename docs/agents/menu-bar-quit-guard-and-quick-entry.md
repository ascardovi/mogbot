# Menu bar, quit guard and quick entry (`agents/tray.rs`, `agents/quick_entry.rs`)

Agents run inside the app, so staying alive, and being reachable while
the window is closed, is part of the product.

**Menu-bar icon.** A monochrome template image (`src-tauri/icons/tray/*.svg`,
drawn by `pnpm icons:build`, re-rasterised by `pnpm icons:tray`): the mark (the M on its own,
on a pixel grid), with a dot while
anything needs you. The menu is a pure function of the agents and their live
status (`tray::menu_model`), rebuilt at most every 300ms on `agents://status`
and `agents://registry`:

- **Needs you** (up to 5): `Name · Needs your OK` (`· 3 need your OK`).
- **Working** (up to 5): `Name · <activity line>`, cut to one short line. An agent waiting for a free slot is listed after the running ones and isn't counted as working: the tooltip says `2 working, 1 waiting for a slot` (`runner::queued`).
- Overflow is counted (`2 more`), not listed. Hidden agents aren't listed; idle ones aren't either.
- **Accounts** (`agents/tray_accounts.rs`), once there are any: each Claude Code and Codex account in the user's order (Claude's first; Codex's named so when both are there), as `Name · 38% left` (the tightest current window, from the engine's last reading), `Name · out until 6:00 PM` (the reset it reported), `Name · not signed in`, or just the name with no reading; `· runs next` on the one the next turn uses. Each opens Use this one first (`wallet::use_first`) and Accounts & usage…. Then **Continue a Terminal chat**: the 5 newest Claude Code chats from the last day that run in the user's own Terminal (every signed-in Claude account's folder; not agent homes, `.worktrees` or other hidden folders, nor a project tab's, which moves on its own), each `folder · time · "first thing typed"` with Continue on <account> for every other signed-in account, those with room first. A click copies the chat into that account's folder (`wallet::carry_session`) and opens it in a new Terminal window: `cd <folder> && env -u … CLAUDE_CONFIG_DIR=<its folder> claude --resume <id> "<continue>"`, never a token (an account kept only as an older build's Keychain token isn't offered). Read every minute; every 20s, chats touched in the last 30 minutes are read from where they were last read, and Claude Code's own usage-limit entry marks that account out (`wallet::mark_out_with_twins`, so agents skip it too) and posts one notification naming where to continue (held during quiet hours). Mogbot can't restart another app's Terminal, so this is the one step left to a click.
- Then Open <name>, New message to Chief… (quick entry), Keep this Mac awake / Keep running when closed (checkmarks, the same `set_stay_on`), Quit <name> (`brand::NAME`).
- Clicking an agent opens its chat (`notify::open_agent`, the notification click's path), showing a window that a close hid.
- The Dock icon's menu shows the same "Needs you" rows, then New Agent…, Open *the Chief* and Quick Message… (`dock_menu.rs`; the menu bar and every key: docs/keyboard-shortcuts.md).

Shown by default **once the user has actually used Agents, or while Keep
running when closed is on** (`AppState.menu_bar_icon`, `None` = that rule).
"Used" is `AppState.agents_used`, set by `tray::mark_used` on the first
message sent to any agent (`agents_send`, so quick entry too) or the first
import (both import paths); an agent that already has a session counts, for
installs from before the flag. Someone who never touches Agents gets no new
icon in a crowded menu bar. Settings → Agents ("On this Mac") overrides it either way.
Rows are engine-agnostic: every engine's turns report through the
same runner status and approval cards. Quick entry stays opt-in (it follows
Keep running only). Turning Keep running off *from the icon*
pins the icon on, so it doesn't vanish under the pointer.

**Quit guard.** ⌘Q, the icon's Quit, ⌘K "Quit…", and closing a
window while it would quit all go through `useQuitGuard`, which asks
`agents_quit_check` (`tray::quit_check`: agents mid-turn or queued for a slot,
agents with a check-in due in the next 24 hours, and agents with an open card,
hidden ones included). Only what a quit actually stops is a reason to warn: a
turn in progress, and a check-in that can't fire while the app is closed (it
runs late, on reopen). An open card is not: it survives the restart and a late
Allow resumes the turn, so it is only said, as "Lead Gen's request will still
be here when you reopen". Nothing stopped: the old "Are you sure?" (and the
icon's Quit just quits). Otherwise "2 agents are still working. Quit anyway?"
(or "Finance has a routine coming up."), naming them, with **Keep running in
background** (macOS; hides every window, `hide_all_to_background`) as the
default, then Quit, then Cancel. The backend brings the main window forward
first, since it may be hidden. The updater's restart is untouched: it still
waits for `agents_busy` to reach 0.

**Quick entry.** A system-wide shortcut (`tauri-plugin-global-shortcut`,
default ⌥Space, Settings → Agents) opens a small floating composer over any
app: its own window (`quick-entry`), created hidden at launch so the shortcut
only shows it, on the display under the pointer, a third of the way down.

- To the Chief of Staff; a leading `@Name` sends it to that agent instead (`quickEntryRecipient`, longest name wins). Other @mentions work as in a chat.
- Dictation is the chat composer's (`useDictation`). The camera runs `screencapture -i -o -x` (drag a region, or Space and click a window) with the composer hidden; the PNG goes to `<agents>/.quick-entry/` (cleared after a day) and is attached like a file. **macOS asks for Screen Recording permission the first time**; the composer says so until a screenshot has worked.
- Return sends (queued like any message), focus goes back to the app you were in (`[NSApp deactivate]`), and "Sent to Chief of Staff · Open chat" stays up 2.4s, unfocused, then hides. Esc or clicking elsewhere closes; closing hands focus back (`NSApp hide`) if the app wasn't in front.
- The shortcut is released while one of the app's own windows has focus, and taken again when they lose it: in-app, ⌥Space stays the composer's hold-to-dictate key.
- Conflicts we can know are refused with a reason (`Accelerator::conflict`): no ⌃/⌥/⌘, macOS's own (⌘Space, ⌃Space, ⌃⌥Space, ⌃⌘Space, ⌘⇧3/4/5, ⌘Tab…), and a bare ⌘-letter every app uses. Another app's global shortcut can only be found by trying; when macOS refuses, the old shortcut is put back and the reason shown.
- Off by default unless Keep running when closed is on (`AppState.quick_entry`): a global ⌥Space takes a non-breaking space from every other app.

Not verified in a real app yet (built and unit-tested only): the icon's look
in a light and a dark menu bar and its dot, the menu rebuilding while open,
the shortcut firing over other apps and full-screen Spaces, the composer
appearing without bringing the main window forward (it's a normal window,
not a non-activating panel), focus returning after send and Esc,
`screencapture` and its permission prompt, and the quit guard from the icon
with the window hidden.
