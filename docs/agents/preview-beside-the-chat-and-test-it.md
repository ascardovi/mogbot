# Preview beside the chat, and Test it (`src-tauri/src/agents/preview_test.rs`)

**Preview** on a result card with a project, or on a copy card, opens a pane
beside the chat (`components/agents/AgentPreviewPane.tsx`) instead of moving
the window to the workspace. **Open in workspace** and **Open in browser**
are the quiet actions in its header (icons, named on hover), beside Test it.
Older cards get it too: only `result.project` or `changes` is needed.

Who gets the room right of the sidebar is one pure rule (`lib/agentColumns.ts`,
tested): the chat keeps at least 420px. When the chat, the panel beside it and
the pane don't fit, the panel gives way first: it is tucked (still open
underneath, back when the pane closes; `usePanelBesidePreview`), and the chat
is told it is closed, so cards stay answerable in the chat. Then the pane
narrows, to its own 420px. With no room for both minimums the pane covers the
chat, as in a compact window. Asked for again while tucked (the working line,
a reply's steps, ⌘K), the panel shows and the pane narrows for it. If all
three still can't fit, the panel takes the pane's place. The preview stays
mounted and returns when the panel closes or the window widens.

- **Open in browser** hands the user's default browser the page the pane is
  on (`previewBrowserUrl`: the dev server's own origin from
  `usePreviewConnection`'s `externalUrl`, never the preview proxy's port,
  plus the current path) through the opener plugin. It exists only while the
  frame's server answers and the app has such an address: nothing is built
  from a project's name or a guessed port. Also ⌘K → **Open preview in
  browser** while it is offered. On a result card's Live preview row, and on
  the result's card in the panel (glance and details), **Open in browser**
  opens the pane with `inBrowser` set: the pane resolves and starts the
  folder as it always does, and opens the browser once, when the address
  exists. So a card never opens an address the app doesn't have. Every
  preview is a server on this Mac's loopback (a project's dev server, a
  copy's on its own port, a plain-HTML folder's static server), so the
  address is one a browser on this Mac can reach while that server runs; it
  is not reachable from another device. A copy card's own action row (Keep,
  Review, Preview, Discard) has no browser button: the pane's header does.

- **Which folder**: decided from the card as the log has it
  (`agents_preview_target` → `preview_test::resolve`), never from a path the
  client names. A live copy's card shows the copy (its own dev port, seeded at
  creation); a kept or discarded copy's card, a plain change card or a result
  shows the project, which must still be one of the user's projects.
- **Port**: a server already up in this app wins, else the folder's saved
  port, else the usual per-folder one (`pick_port`, `preferredPortForProject`).
- **Starting**: through the window's own dev-server owner (App's
  `useDevServer`, passed down as `AgentPreviewServer`), so the install gate and
  the "run this project's commands?" consent are the same ones; the pane shows
  the consent prompt in place, "needs its dependencies installed first" with
  Open in workspace, "has no web preview", or a calm "Starting <name>…".
- **The frame**: the workspace preview's own plumbing (`usePreviewConnection`:
  proxy, injected inspector, health checks) with a smaller toolbar: Back (pages
  this pane visited), the address (paths on this site only;
  `parsePreviewAddress` refuses other hosts), Reload, and a width. What the page
  itself loads is the page's business, as in the workspace preview (the one
  place the webview loads a project's content).
- **Routing**: the pane registers itself (`agents_preview_attach`, one per
  window); `agent_bridge::dispatch_tool` sends that folder's preview tools to
  it (`target: "pane"`; the workspace listener ignores those, the pane answers
  nothing else). The pane registers with no agent CLI.

**Test it** (pane header, or on the result card, which opens the pane and
starts once the site is up) records "Test it in the preview" as your message
and asks the agent (`test_prompt`) to click through the site while you watch.

- **Tools**: `test_open`, `test_click`, `test_type`, `test_scroll`,
  `test_viewport`, `test_page`, `test_console`, `test_network`,
  `test_screenshot`, `test_note`, `test_report` — listed only while the user's
  run is open, only for that folder, refused once the pane is closed or the
  run stopped. They run the existing preview bridge tools against the pane.
  Clicking around your own localhost is local work: like Bold's local work,
  no card, at any level (they're app tools, reachable only after you pressed
  Test it). Everything else in that turn is under the usual rules.
- **Steps are observed**: each action becomes a step in the app's words
  ("Opened /pricing", "Clicked “Sign up”", "Couldn't click …" when it matched
  nothing); typed values never show; `test_note` is the agent's own line
  ("Form showed an error"). Steps stream to the pane (`agents://preview-test`).
  Screenshots are copied into `attachments/<run id>/` (8 at most).
- **The report** (`test_report`: outcome, summary, what's broken) becomes a new
  version of the card, staged for the turn's end like `share_result`. Console
  errors on it are read from the preview's own capture since the run began
  (`preview_console` with `since`). A live copy's card stays a change card, so
  Keep / Discard carry over to the newest version. A copy card without a result
  gets a first one ("Tested <project>"). Too much is refused, never trimmed.
- **Nothing goes silent**: a test turn that ends without a report leaves "The
  test stopped before it reported back."; closing the pane stops the run.
- **Phone**: the card shows the outcome, what's broken and the screenshots as a
  swipeable strip, and **Watch live** (docs/mobile.md).
- Not verified: a full Test it turn against a real engine and dev server in
  the running app (the parts are unit-tested and the pane is seen in the UI
  harness against a fictional site); a report staged in the same turn as a
  `share_result` replaces it.

## A preview that stops by itself (`agents/preview_fix.rs`)

- **Seen where it happens.** `useDevServer`'s exit watcher reports every exit
  the app didn't ask for (`lib/devServerExits.ts`) with the agent whose pane
  shows that folder (`agents_dev_server_exited`). Owner: that pane's agent,
  else the agent that last ran `preview_start` on it while it's working or the
  folder is its copy. No owner: the pane keeps "The workspace shows why".
- **The agent fixes it.** A note from the app (not the user): "Your preview for
  <project> stopped: <reason>. Fix it and restart it with preview_start", with
  the last 60 lines it printed. The reason reads the log first (port in use,
  missing module, compile error), then the exit code.
- **No loop.** At most one automatic wake per folder per 10 minutes; every fix,
  woken or asked, counts; a server that stops again after 2 fixes gets one
  plain error line in the agent's chat instead, then silence until a fix holds
  30 minutes or the user asks again. Settings → Agents → "Fix stopped previews"
  turns the wake off (the pane then offers to ask). From chat too: the Chief's
  `propose_settings_change` with `changes: { fix_previews }` and no agents
  (the Chief only, on its own). Off only has agents do less, so it applies at once
  with a "Settings changed: This Mac: …" line; on is a "Change this Mac's
  settings?" card (`policy_card::mac_proposal`, the card's `mac` field). The
  Settings row reads it again on every policy event.
- **The pane** shows "<Agent> is fixing it…" while that turn runs (15s grace for
  it to start), the frame back once the server is; otherwise "Ask <Agent> to fix
  it", with "Open in workspace" as a quiet link.
- Not verified: a real crash → wake → restart round trip in the running app (the
  decisions and prompt are unit-tested; the pane is seen in the harness with a
  stub PTY that exits).
