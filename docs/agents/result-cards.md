# Result cards (`src-tauri/src/agents/results.rs`)

A finished piece of work comes back as **one** card, not prose plus a pile
of attachments. The agent calls `share_result { title, summary, items[],
checked[], not_verified[], revises?, changes?, project? }` at the end of the
work; the prompt (`prompts::FILES`) tells it to for deliverables, never for
chat.

- **Preview, when it names a project.** `project` is a project's name from
  `project_list`, resolved against the real list (an unknown one shares
  nothing) and stored as its path. The desk's card then offers Preview and
  Test it, which open it in a pane beside the chat only when pressed (see
  "Preview beside the chat"); a revision keeps it. A card riding on
  a change card shows that card's Preview instead. The phone ignores it.

- **Only what exists.** `items` are files (`path`) or links (`url`). A file
  must resolve inside the agent's home or a registered project
  (`files::shareable`, so `..` and symlinks are judged by where they lead)
  and is copied into `attachments/<message id>/`; one bad file shares
  nothing. `.env*` files (examples aside) and private keys (SSH key names,
  `.key`/`.p12`/`.pfx`, any file with a PEM private key block) are refused
  with an honest error (`files::is_secret_file`), here and for `share_file`.
  Links are http/https with no sign-in details in them. `checked`
  and `not_verified` are the agent's own words; the app never fills either,
  and shows each only when given. On the desk the card reads work first:
  a header (a tile for what kind of thing was made, the title, a status pill
  read from the card alone — Finished, Partway through or Earlier version,
  never "verified" — and a v1 · v2 switcher once the chat holds more than one
  version, `resultVersions`), "Changes since v1" set off by a rule, the
  summary, then the media: before/after on a recessed stage (side by side
  with the captions as tags on the pictures, or a slider with a round grip),
  a phone screen shown whole in a device frame when the picture is clearly
  portrait (`isPortrait`, from the picture's own size once loaded), other
  pictures as a small gallery, and a site's "Live preview" row (Test it,
  Open in browser, Open preview). Then files and links as one hairline-divided list (a kind
  tile, the name, type and size or the host, Open, and Copy link for a link;
  the icon from `linkKind`, the address alone, never words), then one Checks
  block with "It says it checked" and "Not verified" split by a hairline
  (stacked under 520px of card, a container query, as with the preview pane
  open). A link's subtitle is left out when it only repeats the title's host
  (`lib/resultItems.ts`). A project copy's "Changes are ready" is the card's
  footer, on the recessed fill to its edges, with the diff stat (+12 −3) by
  the file count.
- **Refused, never trimmed.** Title 120, summary 2,000, each line 300, 12
  lines per list, 12 items (files also ≤ 10, 25 MB each). Cutting a "not
  verified" list would hide exactly what matters, so too much is an error the
  agent fixes. `role: before|after` is only for pictures.
- **One card per turn, at the end.** The call stages the card
  (`results::stage`; a second call replaces the first and deletes its
  copies). When the turn ends, the runner records it after the reply, so the
  reply ends on it and "What it did" hangs under it. A turn that also changed
  a project puts the card **on its change card** (`results::ride_on`: same
  message, the staged id), so a project copy's card is the result card with
  the copy's row inside it, in the card order: ⋯ · Discard · Preview · Ask
  for changes · Review changes · **Keep changes** (the affirmative last,
  neutral). Without a copy, Ask for changes is the card's only action, a
  text action on the right. A turn cut
  off by quitting loses a staged card (it was never shown); its copied files
  are swept on the next launch (`attachments::sweep_unreferenced`: any
  `attachments/<id>/` the raw log never mentions, older than two minutes).
- **No headless turn, no staging.** A take-over's terminal has the same MCP
  URL minus `?turn=`, and nothing would ever take a staged card there. So when
  the caller has no live turn (`broker::is_live`) the card is recorded into
  the chat at once and the agent is told it is there now
  (`results::recorded_reply`); a second call adds a second card.
- **Ask for changes** opens a field in the card itself on the desk
  (`ResultChatProvider`: Enter sends, Escape puts it away, Send is neutral);
  a copy's Ask for changes opens the same field. Where the card can't send
  (a room), it opens the composer with a "Changes to <title> · v1" chip.
  Either way the send carries `revises` (the result id). `agents_send` pins the
  message to the result as the log has it (`revises: {id, version, title}`)
  and adds `results::revising_prompt` ahead of the text. The next
  `share_result` revises that result: explicitly (`revises`) or because the
  user's latest message is that ask and no result came after it. Anything
  the user says after an ask is a new request, so it can't capture an
  unrelated result. Retry on a failed ask keeps its `revises`. A revision keeps the id, becomes version
  n+1, and must say what changed (`changes`), shown as "Changes since v1: …".
  The log stays append-only: the older version is still there, folded to
  "<title> · v1 · earlier version" (`newestResults`), and opens on
  click, for reading only, with its change receipt (See changes, the diff)
  when it rode on a change card.
- **Checks are the agent's.** The list is headed "It says it checked"
  (`CHECKED_HEADING`) with plain bullets, never ticks, on desk and phone.
- **Open** that could only show a file in Finder (off the open allowlist)
  says so in a toast.
- **Wire**: `message.result` (`ResultCard`) on an `agent` or `changes`
  message; the files are also on `attachments`, so the Files list, search
  previews and older clients still see them. Types and the pure rules
  (`newestResults`, `beforeAfter`, `changesLine`…) live in
  `packages/companion-protocol/src/results.ts`, shared by desk and phone.
- **Screenshots**: a preview screenshot's result now names where it was kept
  (`attachments/<id>/<name>.jpg`), so the agent can put it on a result as
  `before` / `after` without taking it again.
- Not built: a PR straight from a non-copy result, recordings, and "Open"
  for a result whose project copy has since been kept or discarded (the
  card then reads as a record).
