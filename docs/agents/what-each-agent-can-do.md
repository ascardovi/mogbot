# What each agent can do (`agents/policy.rs`, `agents/policy_card.rs`)

One policy per agent, inheriting from a team default (`access.json` beside
the agents; the team's independence stays in `independence.json`). Each
dimension is the team's unless the agent has its own; rules add up (team's,
then its own).

| Dimension | Values | Enforced by |
| --- | --- | --- |
| Projects | all / listed / none; how in the one it's set to work in: read-only, its own copy, directly; other projects: read or change | the app: `--add-dir` / Codex writable roots carry only writable projects; `Edit(/<project>/**)` deny rules (Codex: read-only paths) for a read-only working folder or a copy's original; the broker refuses edits outside them and reads of projects out of scope (`policy::verdict` in `mcp::decide`); project tools refuse sessions/push where it may only look (`sessions::call`); copies follow `how` (mirrored to `work_directly`) |
| Folders | paths, read or read-and-change | writable ones are added to the turn; reads in the others pass the broker without a card, writes are refused |
| Apps | all / only some / none | the broker refuses `mcp__<app>__*` calls; the relay refuses a connection (`Connection::grant_for` reads the policy) |
| Browser | yes / no | `--no-chrome` (mirrored to `reach.browser_off`, which the access chain's browser reads) and the broker |
| Independence | team's or its own level | prompt only (`policy::independence_for`; outside text still never goes hard) |
| Proposing for others | the Chief only (admins were removed) | `propose_settings_change` |
| Sent under your name | as its independence allows / only after you OK the exact text (`outward_text_needs_ok`) | the app, at every level including Unleashed (`agents/outward.rs`) |
| Rules | free text | prompt only, and every UI line and card says so |

**The exact-text switch** (`outward_text_needs_ok`, `agents/outward.rs`).
The owner's rule "nothing goes out under my name unless I approve that exact
text" was prompt text only, "(an instruction, not enforced)". Now it is a
typed team or agent setting, set from chat (`propose_settings_change`
`changes.outward_text_needs_ok`; on applies at once, off needs the card) or
from "What it can do". On, any send, post, comment or email under the user's
name (`outward::sends_as_user`: chat and mail CLIs, an AppleScript that sends,
`git send-email`, `gh` issues, pull requests, comments, reviews, releases and
gists and `gh api` writes to them, web writes to chat, mail and social APIs;
a browser step Bold asks for, such as a send click or Enter in a message
box; connector tools that send, post, reply, comment or publish) runs only
after a card whose summary shows the exact words going out
(`outward::texts`: message, title and body flags, here-documents, body files,
a connector's text fields, what was typed on the page), or under an
`ask_plan` grant whose action carries those words in `text` (title and body
together, whitespace aside; a part of the OK'd text is not covered, nor is a
body file the app can't read). No level, standing rule, or card sweep
answers it. A rule whose words already say this ("exact text", "word for
word", "approve … text") turns it on, once, on load (`policy::migrate_exact_text`)
or when added; the rule's words stay. Presets keep it. Limits: words the app
can't read (a file it can't open, a page it didn't see typed) are said so on
the card rather than shown; text an agent typed in a browser step the app
never observed isn't known. A `browser_batch` is read step by step: what its
steps type counts as typed (in the same batch or an earlier one), and it goes
out only when one of its steps does, never because a look or a navigation in
it would ask (observed: a Gmail search, whose link named the account in
`authuser`, carded "Goes out under your name"; `authuser` and email-address
values are no credentials to `egress` now). Reads are reads: a browser
script's search strings ("is:unread needs reply", anything with a mail search
operator or longer than a label) name no control, and Enter in a search box
runs a search, not a send (`go_hard::script_sends`); a `curl -G` and a POST to
an endpoint that only reads (Slack `search.*` and `*.list/.info/.history`,
Notion search and database queries, a Google API's `:search`/`:query`/
`:runReport`, HubSpot search, Airtable `listRecords`, a GraphQL `query` on a
known API host, `gh api graphql` without a mutation) are no network write, so
neither the exact-text rule nor the outside-content rule asks for them
(`go_hard::read_only_post`). A POST anywhere else still writes.

**Who hears about a change** (`policy_card::notes_for`). One note in the
Chief's chat for anything team-wide (the proposer's card, when it is the
Chief); a quiet line in an agent's chat only when its own settings changed.
Observed: one team rule put ~17 identical "Settings changed: New rule…" notes
in every chat in the same minute.

**Presets, from chat only.** Independence is the one scale the user sees, so
neither the desk nor the phone offers presets. The Chief still reaches three
bundles when the user asks for a whole posture in words, each named by the
stop it sets: `trusted` is Bold with projects changed directly, every app and
the browser ("I trust my agents"); `balanced` is Steady (exactly the old
behaviour, the default); `locked` is Careful with read-only projects, no apps
and no browser ("lock everyone down"). A preset for "everyone" sets the team
and clears every agent's own settings (the old admin switch is untouched). Settings →
Independence's one reset, "Reset everyone to the team's settings", is
`same_as_team` for everyone: every agent's own settings go,
the team's are left as they are. "Everyone" with one field clears only that
field. "Make X like Y" copies Y's
own settings.

**Upgrade, no widening.** The first load writes `access.json` from what the
app did: Balanced team, each "Work directly" and each removed browser as that
agent's own setting.

**Chat first.** `propose_settings_change {agents, changes, why}` (any agent
for itself; the Chief for others and the team) puts "Change Hiring's settings?"
in the proposer's chat: one group of plain sentences per set of agents
changed the same way. Nothing changes until Allow (`policy_card::answer_card`,
desk or phone); the card keeps the policy's version, so a stale card applies
nothing. Changes that would strand an open copy or the project an agent works
in are refused up front. A turn answering outside text can't propose. Every
agent's prompt carries "What you may do", its rules, and "never tell the user
to go to Settings".

## Settings from chat (`policy_card.rs`, `mcp.rs` `update_agent`)

North star: every setting is changeable from chat. The rule for which ones
ask: **more room for agents, or anything that reaches outside the Mac, is a
card; less applies at once with a quiet line; secrets never go through chat.**
None of them is changed by a turn answering outside text. "The user's own
message" below means theirs alone (`runner::users_own_ask`): no other agent's
request or app note in the same turn, and a conversation that hasn't read
outside content (`exposure::read_outside`); otherwise what would apply at once
is a card. Every change leaves
a line in the caller's chat and a log entry. The Chief's own settings tools
are `agents/settings_tools.rs`. Tests: `agents/settings_chat_tests.rs`,
`agents/settings_tools_tests.rs`.

| Setting (desk) | From chat | Card? |
| --- | --- | --- |
| What it can do: projects, folders, apps, browser, rules, exact-text OK | `propose_settings_change` | yes; lowering independence and turning the exact-text OK on apply at once |
| Independence, per agent or team | `propose_settings_change` `independence` (Careful/Steady/Bold/Unleashed, or the old names) | raising yes, lowering no |
| An app already connected here, per agent ("let Outreach use Linear") | `propose_settings_change` `changes.connections {give, take}` | giving or widening to full yes; taking away or down to read no |
| Fix stopped previews; Keep this Mac awake; Keep running when closed; Open at login; Your Chrome | `propose_settings_change` `fix_previews` / `keep_awake` / `keep_running` / `open_at_login` / `your_chrome`, the Chief only, on their own | on yes (open at login is a LaunchAgent); off no |
| When every account of an engine is out | `set_engine_fallback` (Chief) | carry on with the other engine yes; wait / ask first no |
| Which account turns use now | `use_account` (Chief) | no on the user's own message alone; a standing card otherwise |
| Account order, rename, add one | `manage_account` (Chief, the user's own message only) | no on their message alone, a card when another agent's request rode with it or the conversation read outside content; adding opens the engine's sign-in on the Mac (`agents-open-settings`), finished by the user there |
| One agent's routines cap (its Usage tab) | `update_agent` `routine_cap` (Chief): tokens ("2M", 2000000) or "off" | setting or lowering it no; raising or clearing it (more room for unattended work) no on the user's own message alone, a card otherwise |
| One agent's Runs on | `update_agent` `account` (Chief) | no on the user's own message alone (the editor's "Runs only on Work" line); a card otherwise: which of their accounts it spends |
| Quiet hours | `set_quiet_hours` (any agent); also Settings → Notifications and the phone (`agents.quietHours` / `agents.setQuietHours`) | no when they hold back as much or more (a check-in setting them from memory); turning them off or leaving part of the current window out is a card unless the user's own message asked |
| Morning brief | `set_morning_brief` (Chief only); also Settings → Notifications and the phone (`agents.morningBrief` / `agents.setMorningBrief`) | no for its time, on/off and quiet days; adding a read-only check is a card unless the user's own message asked; never from outside text |
| Theme; Slow down on battery | `change_app_setting` (Chief) | no, except Slow down on battery off, which is a card unless the user's own message asked; the desk follows (`app-theme-changed`, `app-settings-changed`) |
| New agents' engine and model (Settings → Agents → What agents run on) | `change_app_setting` `new_agents_engine` / `new_agents_model` (Chief), checked as Settings checks them (`defaults::set`) | no: what new agents run on, not what they may do |
| Agents in the menu bar; Quick message on/off | `change_app_setting` `menu_bar_icon` / `quick_message` (Chief), written by the same command as Settings (`agents_set_desktop_settings`) | no |
| Projects', Appearance's and Advanced's switches: compact toolbar, element breadcrumb, terminal GPU, keep dev servers running, project thumbnails, Spotify controls, commit message, credit in commits, usage analytics | `change_app_setting` (Chief; keys in `settings_tools::SWITCHES`) | turning commit message, credit in commits or analytics on writes outside this Mac: a card unless the user's own message asked; everything else, and any of them off, no. Emits `app-settings-changed` with what changed: Settings reads again and each window follows (`followAppSettings`) |
| Accent colour | `update_agent` colour on the Chief (the accent is the Chief's colour) | no |
| Free disk space in agents' folders | `free_up_space` (Chief) | no: regenerable folders only (`disk::free_up`) |
| Open a page of Settings ("open my phone settings") | `open_settings` (Chief): `page` is one of the window's pages (`settings_tools::SETTINGS_PAGES`, the desk's `lib/settingsPages.ts`); emits `agents-open-settings` `{ section: "page", page }` | no: it only opens the page, changes nothing |
| Which account turns start on ("use my personal plan") | `use_account` (Chief): puts that signed-in account first in the order (`wallet::reorder`), failover unchanged | no when the user's own message asked; a card when another agent or a routine did; never for outside text |
| Engine, model, effort, routines' model | `update_agent` (Chief) | no: what its turns run on, not what they may do; one "Now on Opus · High from its next message" line, as the editor leaves |
| Mute an agent's notifications | `update_agent` `muted` (Chief) | no; unread and the badge still count it |
| Save new skills (skills) | `update_agent` `learn_skills` (Chief) | Ask me and Off no; Automatically no on the user's own message alone, a card otherwise |
| Name, role, look; unbinding from a project | `update_agent` / `create_agent` (Chief) | no (a card in a turn answering outside text, as before) |
| Binding an agent to a project (more reach), changing its instructions | `update_agent` `project` / `instructions` (Chief) | no on the user's own message alone; a card otherwise ("Works in: shippy", "New instructions: …", with Runs on on the same card when it changes too; `mcp::update_widens`) |
| Logins and secrets | `request_login`, `request_secret` | their own cards; never a value in chat |
| Not from chat | the phone pairing and revoking, Remote Access on/off and its push PIN, removing an account and its sign-in, the quick-message shortcut's keys, the projects folder, the agents' browser switch, the phone's own appearance and text size | each is either a security wall that must be confirmed on the desk (pairing, Remote Access, PIN), a key or folder the user picks with their own hands (a shortcut is recorded from a key press, a folder from the picker), or rarely asked for; `open_settings` opens the page |

**An app already connected** (`policy_card::GrantChange`). No sign-in and no
token: the tool finds the one connection for that app (service id or title,
however spelled; `account` when there are several) and the card shows "Can
use Linear (sam@acme.com), read only". Access is read unless `full` is asked
(full still asks on a card before each send or change). A grant the agent's
settings would hide is refused with the `apps.add` to put in the same change.
Team targets are refused: apps are per agent. Allow re-checks each agent's
access is what the card showed (`connections::set_access`), else applies
nothing. An app not connected yet is the agent's own `request_login`.

**This Mac's switches** (`policy_card::MacChange`) are read back from the
thing itself (`commands::remote_access::stay_on_now`) and written by the same
code as Settings (`write_stay_on`, then `sync_stay_on` for the menu bar and
quick entry). Only what differs from now is put on the card.

**What its turns run on** (`mcp::run_settings`): "Opus", "opus", "default"
and "auto" are understood; anything the engine doesn't list is refused with
the list. No card, because a model or effort changes cost, not reach.

**UI.** Edit agent → "What it can reach" (lines with Team default / Its own /
instructions, quick menus, "Use the team's", "Change in chat"; no
independence line, the slider above it is the one control); Settings →
Independence → "What agents can reach" (the team's lines, "Reset everyone to
the team's settings", ⌘K "What agents can reach…"); phone: read-only
"What it can do" (`agents.policy`) with "Change in chat", and the card.

**Residuals (not enforced).** Shell commands still go through the usual card,
and an "Always allow" rule for one (e.g. `npm run build`) can write into a
read-only project; Claude Code reading outside its folders without asking is
not verified here, so read-scope is only as strong as that prompt; on Codex,
reads aren't limited and apps are limited only for connections served here;
take-over ignores the policy (the person at the keyboard answers). Seams: the
Chief's work for others reads `policy::is_admin`; Go-hard auto-allow should read
`policy::independence_for`.
