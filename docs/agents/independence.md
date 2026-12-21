# Independence: how much agents do on their own

**One idea, one name, one control.** Independence is the only answer to "how
much does it do without asking me": one four-stop slider, titled
"Independence", everywhere it is set (Settings → Independence,
Edit agent, the phone's Settings and agent sheet, Agent controls), with the
same one line per stop from the protocol's `independence.ts`. There is no
second scale: the three presets ("I trust my agents", "Balanced", "Locked
down") are gone from the desk, and what agents can *reach* (projects, apps,
the browser) is a list of settings, not a scale (see "What each agent may
do"). Menus and titles say "Independence…", "<Agent>'s independence" and
"Each agent's independence". The engine's own limits are worded as what the
engine holds to *under* the level, in plain words ("It changes files in its
project and its own folder without asking. For anything else, its
Independence setting decides whether it asks you first.",
`engineProtections`), under Advanced in Edit agent (it's for people who chose
an engine on purpose, and nobody can act on it while reviewing a new agent),
never beside the level as a second answer.

One choice for the whole team (`agents/independence.rs`), drawn on desk and
phone as one four-stop slider titled "Independence", "Asks a lot" at the
left end and "Just does it" at the right:

| Stop | Stored id | Its line under the slider |
| --- | --- | --- |
| **Careful** | `often` | Reads and looks around; asks before bigger changes. |
| **Steady** (the default before 1.0.14; still where an older install that never moved the slider runs) | `judgement` | Reads and edits; asks before running changes or anything leaving this Mac. |
| **Bold** (a new install starts here, `independence::NEW_INSTALL`) | `go_hard` | Does local work on this Mac; asks before anything leaves it. |
| **Unleashed** | `full_send` | Does anything; only stops before spending money. |

Under it, at every stop: "Always asks before spending money." The names were "Check with me often", "Use
good judgement", "Go hard" and "Full send" until the slider; the stored ids,
the protocol and the tools kept the old ids, and the Chief still reads the old
names as the same levels (`Level::parse`). Each line is held to what the level
really answers (`autoallow::allows`, `go_hard::asks`): Careful answers no
card (only `acceptEdits` file edits in its own folder or copy, and the engine's
own read tools, go through); Steady answers reads; Bold allows local work and
network reads and asks for anything leaving the Mac (pushing, sending,
publishing, deploys, network writes) and for `sudo`, deletes outside the work
folders and credentials; Unleashed asks only the floor (money, credentials,
deleting for good, pushing to production or a protected branch, publishing a
package, `sudo` and system persistence). Words and ids live once in the
protocol's `independence.ts`; the desk draws them in `IndependenceSlider.tsx`,
the phone in `mobile/src/components/IndependenceSlider.tsx` (one adjustable
control for VoiceOver; arrows, Home and End on the desk). "Go full send" or
"unleash it" to the Chief raises one settings card (`propose_settings_change`,
`independence: full_send`).
Not asked in onboarding: the default asks before anything risky, and the
Chief offers a change when the user sounds fed up (`agents/level_hint.rs`).
Kept in Settings → Independence, ⌘K
"Independence…", and the phone's Settings
(`agents.setIndependence`, audited; read from the overview's `independence`).
Saved in `agents/independence.json`.

**Each agent may have its own** (the owner: "I want some of my agents to be
super autonomous, Bold, Unleashed, and some of them not to be"). The team's
level is the default; an agent's own is kept with its settings in
`access.json` (`Overrides.independence`), and what it runs at is its own, else
the team's (`policy::chosen_level`). Every decision path reads that: the
auto-allow in `mcp::decide` and the card sweep, Bold's and Unleashed's
lists, the browser gate, "work in its own copy" at Bold, who may search a
teammate's chat, and the prompt's "How much to do on your own"
(`policy::independence_for`). A turn answering outside text is capped exactly
as before (`independence::for_turn`), whatever its own level.

- **From chat (primary).** "Make Finance careful" or "put Social
  Posts on Unleashed" to the Chief: `propose_settings_change` with that agent
  and `independence`. Raising one (above where it is, including putting it
  back on a higher team level) is one card. Lowering only, with nothing else
  changing, applies at once with a "Settings changed: …" line in the chat and
  each changed agent's (`policy_card::lowers_only`).
- **On the desk.** The agent editor's "Independence": the same slider, with
  "Same as team" (or "Use the team's (Bold)" when it has its own) beside the
  title; moving it gives the agent its own level, saved at once
  (`agents_policy_set`, which also answers open cards a raise now covers).
  The sidebar row shows a tiny label ("Unleashed", "Careful") only when
  the agent's level differs from the team's; Settings → Independence
  says "Agents set on their own: N" when any are.
- **On the phone.** The same slider on the agent sheet and in Agent controls,
  with "Same as team" (`agents.setAgentIndependence { agentId, level |
  "team" }`, audited; a Mac that doesn't serve it shows no row; raising past
  the team's asks first in Agent controls), the same row label on Home, and
  the count under Settings' slider. The overview carries each agent's own level as
  `independence` (absent: the team's).

**The Chief offers a change when you plainly want one** (`agents/level_hint.rs`).
A cheap check on the user's own typed messages, in any chat, for whole phrases:
tired of being asked ("just do it" as its own sentence, "stop asking me", "too
many cards") or unhappy that something went ahead ("why did you do that without
asking me?", "should've asked me"). Either leaves a hidden note for the Chief's
next turn naming the agent, its level and the direction (from another agent's
chat, a team note). The note itself tells the Chief to
offer once, in a line ("Want me to put Finance (or the team) on Unleashed?",
the card ready; or "Want Finance to check with you before that?", which applies
at once), and to drop it for the day if the user passes; nothing is added to the
Chief's system prompt for it. At most one note per agent every 24 hours (`level_hints.json`), and
none when it would be moot (already Unleashed, already Careful).

The level is one short app-owned section of every agent's system prompt,
built from code each turn (so existing and imported agents get it on their
next turn, nothing in their CLAUDE.md is touched) and fixed per level (the
prompt cache only breaks when the user changes it). Bold tells an agent to
do what it was asked without asking at each step, stopping only for money,
identity, sending or publishing as them, pushing, deleting their data or
credentials. Bold and Steady both carry the "whatever it
takes" block (`independence::RELENTLESS`): be relentless and resourceful;
when blocked, try every route (its tools, the user's files and CLIs,
connected apps, their signed-in Chrome, search, a small script, another
agent) before asking; never stop at the first error or hand back work it can
do; never end a turn silently unfinished, but finish or say exactly what's
left and the one thing it needs.

**Which cards it answers** (`agents/autoallow.rs`). `acceptEdits` still asks
for a plain `ls -la ~/SomeFolder` outside the agent's folders, so a card per
look was the norm even when the user had said "go hard". The level now also
decides local cards, in `mcp::decide`, after a one-time grant and an Always
allow rule and before a card, for Claude Code's permission prompt and Codex's
approval requests alike (both arrive as the same `Bash` / `Edit` / `Read`
calls):

| Level | Answered without a card |
|---|---|
| Careful | nothing (as before) |
| Steady | reads |
| Bold | everything except its short ask list (`agents/go_hard.rs`) |
| Unleashed | everything except spending money (`go_hard::spends`, `browser_gate::floor_control`) |

**Unleashed** (the owner, 18 Nov 2026: "Unleashed will do anything except
for spend money without your permission. That's all it should ask for").
Sending, posting, publishing, pushing to any branch, production deploys,
deleting for good, credentials and system changes all run without a card.
The one thing that asks is **money** (`go_hard::spends`): a write to a
payment API, the `stripe` CLI changing anything, a connector that pays,
charges, buys, refunds or moves money, and in the browser a click on a
pay/buy/checkout control or page (`browser_gate::floor_control`). Turning it
on carries a clear warning. Each send leaves
"Sent without asking — Unleashed · …" in "What it did", and the turn ends on
one chat line naming what happened ("Without asking (Unleashed): posted on
x.com 3 times, pushed branch fix/copy", `agents/full_send.rs`), read from the
command or tool and its arguments, else the command's first words; there are no
Undo or Open links
yet. The exact-text switch below holds sends even here. After outside
content only raw data leaving this Mac and new packages ask
(`go_hard::moves_data_off_mac`). **Outside text never gets Unleashed**: such a
turn's prompt and browser run at "Steady" and its approvals by Go
hard's outside-text rules.

At Bold and Unleashed **every agent reads the team folder** (each agent's
home: its files, chat log, CLAUDE.md) and copies out of it into its own home or
a project without a card; `wallet.json`, `connections.json`, anything named
like a secret, and writes into another agent's home still ask.

**Bold is allow-by-default** (after the owner's report that it still asked
for nearly every step: worktrees, `npm ci`, dev servers in the background,
`pkill`, copying `.env.local` between his projects, scripts on a page). It
behaves like Claude Code's "do anything" mode and does not use the classifier
below; it asks only for:

- `git push` of any kind (force, deleting a remote branch), `git send-email`
- `gh` acting as the user: `pr create|merge|review|comment|close|edit|ready`,
  `issue create|comment|close|edit`, `release create|edit|delete`, `repo
  create|delete|edit|rename|archive`, gist/workflow/secret/label writes, `gh
  api` with a write method or fields
- `npm`/`pnpm`/`yarn`/`bun` publish (and unpublish, deprecate, dist-tag)
- deploys: `vercel` (bare, `deploy`, `--prod`, promote, alias, env add/rm),
  `netlify deploy --prod`, `fly deploy`, `firebase deploy`, `wrangler
  deploy|publish`, heroku/railway/surge releases
- sending: `mail`, `sendmail`, `osascript` naming Mail / Messages / send,
  Slack / Discord / Telegram / Signal / Twilio CLIs
- Stripe with `--live` (except list/retrieve/logs)
- `curl` / `wget` / `http` that write (a non-GET method, `-d`, `--data*`,
  `-F`, `-T`, `--json`, httpie fields) to a host other than this Mac
- `sudo`, `su`, `doas`; `rm -r` outside the user's projects (`~/ShipStudio`,
  `~/Projects`, `~/Desktop/Projects`, `~/Developer`…, the projects root, any
  git working copy below the home), the agents' homes and temporary folders,
  and always for the home itself, `~/Library` and `/`
- writes to `~/.ssh`, Keychains, shell profiles, `~/Library/LaunchAgents`,
  the app's own data (another agent's home, this agent's log and
  instructions), or outside the home and temporary folders; reading a
  credential store (`~/.ssh`, Keychains, `~/.gnupg`) or the app's own data
  (listing one with `ls` shows names only and runs):
  its tokens, and the agents folder's account files (`wallet.json`,
  `connections.json`). The Chief reads the rest of the agents
  folder (every agent's `CLAUDE.md`, chat log, timeline) without a card;
  other agents read only their own home; `crontab` (except `-l`),
  `security`, `launchctl`, `diskutil`, `dd`, `csrutil`, `pmset`, `nvram` and
  other system tools; `defaults write` / `delete` / `import` (any domain)
- connector tools whose name sends, spends, deletes or deploys (send, post,
  publish, pay, delete…), judged **as a verb only**
  (`go_hard::verb_position`): the first word, or the word after a lead-in
  like `create_` / `do_` / `schedule_` / `add_`, past a first word that only
  repeats the server's name (`slack_post_message`). So `post_message`,
  `createPost`, `send_email` and `publishPost` ask, while `capturePost`,
  `upsertSocialPosts` and `listPosts` run ("post" there names posts). A
  verb that reaches another person asks the same way (16 Dec 2026, after
  `askClient` and `queueForPerson` reached clients with no card): ask, tell,
  answer, notify, message, email, mail, text, dm, sms, remind, and queue…for,
  hand over / handoff, connect…channel (`go_hard::reaches_a_person`), so
  `askClient`, `tellClientPlanChanged`, `answerClientQuestion`,
  `handOverClient` and `connectClientChannel` ask while `updateDeal`,
  `addNote`, `createTask` and `myDay` run. Code
  hosts' and databases' writes ask too; uploads in the browser, except a
  picture, video or PDF inside the agent's own home, or a picture or video in
  the projects folder unless that folder is the home folder or above it
  (`browser_gate::own_media`: the post's words already had their OK, and a
  card per picture was twelve extra cards for twelve posts; a rendered video
  in a project asked again, 2026-11-18)
- a network request with a secret in its address, query or headers
  (`agents/egress.rs`, below): `curl` (and its `-u` / `-b` /
  `--oauth2-bearer`), `wget`, `http`, `gh api`, a `git` remote with a
  password, WebFetch, WebSearch. Requests to this Mac are exempt
- after outside content in the turn (`agents/exposure.rs`, below): network
  writes off this Mac (`go_hard::sends_off_mac`: `curl`/`wget`/`http`
  writes, `gh` writes, `git push`, `ssh`, `scp`/`rsync` to a host, `nc`…)
  and packages new to the project (`agents/installs.rs`)

Wrappers are judged by what they run: `env`, `xargs`, `timeout`, `eval`,
`nice -n N`, `time -p`, `caffeinate -t N`, `arch`, `lockf`/`flock`/`script
FILE`, `find -exec` / `-execdir` / `-ok` (with `{}` as what it finds) and `find
-delete` (like `rm -r` of its roots); a package manager's runner (`pnpm
dlx`/`exec`, `npm exec`, `yarn dlx`/`exec`, `yarn <bin>`, `bun x`) like `npx`.
`$'…'` is read as the word it makes, `>|` as a write, and `pushd` moves like
`cd` (a `cd` it can't follow makes a relative `rm -r` ask). Quoted text kept
in a variable or given to `echo` is data unless a shell reads the line,
wherever it stands (`timeout 5 sh -c "$X"`, `find -exec sh`, `$SHELL -c`,
`python3 -c "os.system(…)"`). Here-document bodies stay data, except a
script the line writes and then runs (`cat > a.sh <<EOF … EOF; sh a.sh`,
`echo '…' > a.sh && ./a.sh`), which is judged by what it says, and so is a
shell script on disk written in the last 30 minutes that a shell runs; an
older one, or a Python or Node file, runs as before. A program word that
can't be read (`$X push`, `$(cat p) publish`) is judged by its arguments:
it asks when they would ask for `git`, `gh`, `npm`, `rm`, `curl`, `stripe` or
a deploy CLI (so `$PY render.py` and `$(npm bin)/eslint .` run); `$(echo
git)`, `$(which git)` and `$(pwd)` are read as what they print. A name set
more than once on the line (or with `export` / `declare`) is judged at each
value it was given. A git alias runs what it stands for (`-c alias.x=…`, a
`git config alias.x` earlier on the line, the repo's and the user's git
config), and `npm run` / `pnpm` / `yarn` / `bun run` / `make` what the
folder's `package.json` script (with its `pre`/`post`) or Makefile target
(with its prerequisites' recipes) says, one level read from disk; an
unknown script runs as before. `ssh host git push` is judged like `ssh host
"git push"`. `curl -K` / `--config` (a request the line doesn't show) and
`osascript` sending System Events keystrokes or clicks ask at every level.
`mv` / `trash` of the home or one of the user's own folders (Documents,
Desktop, Downloads, Pictures, Movies, Music, Library…), `rsync --delete`
into a folder `rm -r` would ask for and `--remove-source-files` from one ask
like `rm -r`. A relative path whose folder isn't known for sure is resolved
against the folder the line is in, and asks when it lands on something in a
credential store or the app's data that is there (`cd .. && cat
../bridge.json` from an agent's home); a guess naming nothing there was made
from the wrong folder and runs.
`go_hard_hardening_tests.rs` holds the owner's everyday work (git, builds,
project installs, dev servers, local scripts, network reads, here-document
scripts) card-free, after outside content too, and
`go_hard_local_scripts_tests.rs` the overnight counting scripts and their
variants, with scripts that send off this Mac still asking.

Everything else runs: local git (commit, checkout, branch, worktree, merge,
rebase, stash), builds, installs, dev servers, backgrounding, `pkill` /
`kill`, copying `.env` files between projects, network reads, localhost
requests (writes included), file work in the home. Command lines are split
into every command they run, including quoted ones (`bash -c "git push"`) and
those after `do`/`then`; `cd` is followed through the line. Quoted words
given to `echo` / `printf` or kept in a variable are split too, but their
`<` and `>` are text, not redirects, unless the line hands text to a shell
(`| sh`, `eval`, `bash -c`); a `$(…)` inside them still runs and is judged.
Before, `echo "<style>$(cat a.css)</style></head>"` building a local page
read `</head>` as a write into `/head` and asked at Unleashed on every
render. Text no program on the line runs as shell isn't split into commands
at all (`go_hard::inert_text`): what `echo` / `printf` print, a `git commit
-m` message, a `gh --jq` expression, an interpreter's inline code (`python3
-c "…"`, `node -e '…'`) that starts no process, and the arguments after a
script (`python3 check.py 'free until'`); a line that hands text to a shell
reads it after all. Brace expansion inside a word (`cp a/*.{png,md} out/`)
is one word, an `awk` `>` outside a `print` is a comparison, and `pmset -g`,
`diskutil list|info` only read. Observed 2026-12-17: an overnight job
stopped on a card for a read-only row count in its own home, because the
glob in `python3 -c "…glob.glob('exports/*.xlsx')…"` was read as a hidden
program and `echo "$x: …"` as one named `$x:`. Replaying the 1,754 recorded
command cards at Bold, 264 asked only for reasons like these; none of them
asks now, and none that didn't ask before does.

**A script's text is not a pipe.** The check for code piped into a shell or
interpreter (`go_hard::pipes_code_in`) reads the line without here-document
data, as the other text checks do (`without_heredoc_data`; a body a shell
runs is kept). It used to read the data too: a Python script written with
`cat > fix.py <<'EOF'` whose text held an apostrophe in a comment and a
closure's `|w|` read as a pipe into a program, and the write asked ("Runs on
this Mac.", observed 18 Dec 2026). A script the line writes and then runs is
still read as that script (`script_run`, `interpreter_script`).

What counts as data is narrow, because everything else leans on it (security
review, 18 Dec 2026; each of these ran `git push` unread). A body is kept as
commands when the shell is named in quotes or by a variable (`"bash" <<EOF`,
`$sh <<EOF`), when the line ends in a pipe whose other end is past the body
(`cat <<EOF |`), or when the line carries on after the closing word's `\`.
With an unquoted closing word the shell runs each `$(…)` and backtick in the
body, so those are kept and judged (`heredoc_substitutions`); a quoted word
(`<<'EOF'`) leaves the body as text. A `<<` in `$((1<<2))` or after a `#`
opens no here-document, so the lines after it are read as the commands they
are.

**Scripts that write to the network ask.** The code of every script a line
runs through an interpreter (a here-document it reads, inline code, a
script it wrote or wrote in the last minutes) is read for a network write:
`requests.post`/`.put`/`.patch`/`.delete`, `urlopen` with `data=`, `fetch`
with a body or a method other than GET, `axios.post`, `smtplib`, a socket
send (`go_hard::code_sends_off_mac`). One whose every address is this Mac
runs; one going elsewhere, or whose address isn't written out, asks at Bold,
and counts as a network write after outside content. A script that only
reads and writes local files, or reads the web, runs. Like the other
script checks it reads text, so a script that hides what it calls isn't
seen.

**Script files, comments and reads (2026-12-17).** A shell script the line
runs by its path or with `sh`/`bash`/`zsh` (one it writes on the same line,
or a file on disk no larger than 64 KB written in the last 30 minutes) is
judged by its text, with every rule above: a script that only moves files
in the agent's own folders runs, after outside content too; one with a push,
a send, a delete outside the work folders, a credential, persistence or
`sudo` in it asks, and so does a script it calls in turn that it can read.
The file is read when the call is decided; the engine could change it before
it runs only with another call, which is judged on its own, and the next run
reads the new text. An older file, a binary or one it can't read keeps the
old behaviour: it runs unread, as it did before (reading every older script
in agents' homes would have put 17 new cards on the recorded ones). A `#`
where a word starts is a comment and runs nothing (a script's `#!/bin/zsh`
was read as a `zsh` handed the whole file); quoted text after `zsh
file.sh` is the script's arguments, code only after `-c`, in a here-string
or for `eval`; `xargs` naming its own program (`xargs -0 ls -t`) hands its
input over as arguments, while `xargs env`, `xargs -I{} {}` and `xargs sh`
still count; an interpreter's arguments after its inline code (`python3 -c
"…" $f`) aren't code unless the code runs them (`exec(`, `os.system(`);
single-quoted text is never a brace program unless the line hands text to a
shell. Reading shell profiles, cargo/npm/git config and launch agents runs;
writing them asks, by redirect, `tee`, `sed -i`, `cp`/`mv` or a terminal
editor, and `~/.cargo/config(.toml)`, `~/.npmrc` and `~/.yarnrc(.yml)` are
now written only with a card. `launchctl getenv|list|print` and `log
show|stream` read; `launchctl setenv|load|bootstrap|unload|remove|kickstart`
ask. Arithmetic (`$(($(wc -l < f)-1))`) is a number, its `$(…)` still
judged; a `gh api` GET with a `--jq '{id, owner: …}'` filter reads, while a
method other than GET, any field flag and every `gh` create, merge, close,
edit, comment or review still ask (`go_hard_script_files_tests.rs`, with the
cards from that morning). A card's "Can't be always allowed" reason names
the command that is on the floor, not the first with a scary name: a
signed-in request ending in `rm -f /tmp/me.json` says "it uses a
credential", not "it deletes for good" (`remember::floor_reason`).
Relative paths
are only judged for `rm -r` (against the turn's folder), because the engine's
shell keeps its folder between calls. What it can't parse runs: the list is
what has to be right, and `go_hard_tests.rs` holds every item on it and the
owner's real commands (fictional paths).

A turn answering outside text at Bold keeps Bold for local work and
reading (reading a page is the job), and additionally asks for any network
write (localhost included) and for running a package fetched by name (`npx
pkg`, `npm i pkg`, `pnpm add`, `pip`/`brew`/`cargo`/`go install`, `curl … |
sh`).

The two lower levels use the allow-list classifier (`agents/autoallow.rs`):

- **Reads**: read-only commands and file reads anywhere the user's account
  can read (`ls`, `cat`, `grep -r`, `rg`, `find` (its `-exec` judged as the
  command it runs),
  `git status/log/diff/show…`, `gh pr/issue/repo … view/list/status`, `gh api`
  GETs, `jq`, `defaults read`…), except credentials and private stores:
  `~/Library/Keychains`, `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.config/gh`,
  `~/.codex`, `~/.claude`, shell profiles, browser profiles, Mail, Messages,
  the app's own data (every agent's home but this one's) and `~/.<slug>`, and
  any `.env`, key, `*credential*`, `*secret*`, `*token*` or `*password*` file.
  A recursive read of a folder that holds one of those (`grep -r x ~`) asks.
- **Local work** (no level answers this class any more since Bold became
  allow-by-default; hand-offs and routine steps still use it): creating, editing, moving, copying, linking,
  `chmod` (no setuid) and unpacking inside the home, never into a shell
  profile, `~/Library/LaunchAgents`, `~/Library/Preferences`, a PATH folder,
  a protected place above, the agent's own log files, or any `.git` /
  `.shipstudio` folder (git's hooks live there); deleting only folders the tools rebuild
  (`node_modules`, `dist`, `build`, `.next`, `target`, `.cache`, and what is
  inside them) in the agent's own home or its copy of a project — every other
  delete asks, even there; the project's build, check and test
  tools (`npm test`, `pnpm run build`, `cargo test`, `npx tsc`, `make test`…);
  and scripts in the home whose text is read first: a shell script line by
  line through the same classifier, other languages refused on sight of
  anything that spawns, reaches the network, deletes or names a protected
  place. That last check reads only the script, not what it imports (not
  verified beyond that).
  Also local work: `git fetch` / `git pull` (no helper programs or `ext::`
  remotes), `curl` / `wget` GETs to http(s) with no body, form, upload or
  config file; writing inside `/tmp`, `/private/tmp` and macOS's `$TMPDIR`;
  installing packages (`npm/pnpm/yarn/bun install|add|ci`, `npx` / `pnpm
  dlx` / `uvx` / `pipx run`, `pip`/`uv`/`pipx install`, `cargo add|install`,
  `go get|install`, `brew install|upgrade`). Each package is checked against
  what the project already has (`agents/installs.rs`): declared in its
  manifest or lockfile (`package.json`, `requirements*.txt`,
  `pyproject.toml`, `Cargo.toml` / `Cargo.lock`, `go.mod`, `Brewfile`) or
  already in its `node_modules`, in the folder the command runs in or one
  above it up to the home; a short list of well-known tools (`typescript`,
  `prettier`, `eslint`, `vitest`, `pytest`, `ruff`, `jq`, `gh`…); or one the
  user already allowed on a card for this project. A package that is none of
  those still goes through at Bold, but **in a turn that read outside
  content it asks, once per project**: allowing its card remembers it
  (`installs.json`; a bound agent's copies count as its project, an unbound
  agent's home is its own). An install naming no package (`pnpm install`,
  `npm ci`, `pip install -r requirements.txt`, `cargo build`) always counts as
  the project's. Never global
  (`-g`, `--prefix`, `--target`, `--break-system-packages`), never from a raw
  address (`https://…`, `git+…`, `github:…`, `npm:`, a tarball) or another
  registry or index; and anything on a
  top-level folder this Mac doesn't have and this account can't make
  (`/workspace/…`, Grok-era paths: it fails at once). Web searches and page
  fetches (`WebSearch`, `WebFetch`, Codex's web search) are reads.
- **Secrets never leave in an address** (`agents/egress.rs`). Before a
  network request goes through on its own (`curl` / `wget` GETs, `gh api`,
  `git fetch <url>`, WebFetch, WebSearch, the browser opening a page) its
  address, query and headers are checked; a card if any carries a value the
  app keeps in the Keychain (agents' secrets, connections' tokens) or one in
  the environment under a secret-looking name, as written or percent-encoded,
  anything shaped like a credential (`ghp_…`, `github_pat_…`, `sk-…`,
  `xoxb-…`, `AKIA…`, a JWT, a PEM block), a password in the address, a query
  parameter named like one (`token=`, `api_key=`, `sig=`…), or a credential
  header written out (`Authorization`, `Cookie`, `X-Api-Key`…). `curl -u`,
  `-b`, `--oauth2-bearer` and client certificates always ask.
- **Always a card, at every level** (`autoallow::ALWAYS_ASK` plus everything
  unrecognised): `git push`, `commit`, `reset` and every other git write,
  `gh` writes (`pr create|comment|review|merge|close|edit`, `release create`,
  `gh api` with a non-GET method, fields without `-X GET`, `--input` or
  `graphql`), `curl`/`wget` with a method other than GET/HEAD or a body,
  other network tools, mail/Slack/hosting/cloud CLIs, `npm publish`,
  installs from raw addresses or global ones, `curl … | sh`, `rm` / `trash`
  of the user's files, `sudo`, `chown`, `chmod` on system paths, launch
  agents and shell profiles, `~/.ssh`, the app's data and other agents'
  homes, `security` (Keychain reads included), `osascript`, `launchctl`
  (except `list` / `print`), `defaults write`, `crontab`, `open`, `kill`,
  connector tools, payments, and Codex's "Allow more access" cards.
- **Wrappers are judged by what they run**: `bash -c` / `sh -c` / `zsh -lc`,
  `eval` of words written out, `env [NAME=value…] command` (harmless names
  only; `env` alone prints the environment and asks), `time` / `nice` /
  `timeout`, `find … -exec cmd {} ;` / `-delete` (the command on anything
  under the roots), and `python -c` / `node -e` (their code read the way a
  script is). `xargs` runs only listing commands; whatever can't be parsed
  asks.
- **Loops and variables**: `for NAME in …; do …; done`, `while`/`until`/`if`
  and a line that only sets a variable (`RID=$(gh run list …)`) take the
  class of the commands inside; a variable that changes how programs run
  (`PATH`, `IFS`, `DYLD_*`, `GIT_*`, an exported name…) asks.
- **Compound commands** are split into every command they run (`&&`, `||`,
  `;`, `|`, `&`, line breaks, `$(…)`, backticks, `bash -c '…'`) and take the
  class of the most dangerous part. Variables other than `$HOME`,
  here-documents, subshells, `eval` of anything known only when it runs,
  unknown programs and anything that doesn't parse ask. Paths are judged as
  written and where they really are
  (a symlink out of the home asks), ignoring case on macOS and Windows,
  whose disks do (`~/.SSH` is `~/.ssh`). On Windows `C:\…`, `C:/…`, Git
  Bash's `/c/…` and its `/tmp` are placed like a Mac's paths; a share, a
  drive-relative `C:x` or a path with no drive asks (`agents/paths.rs`).
  When in doubt, a card.

Each one answered this way leaves a step in the turn's "What it did"
("Allowed automatically — Bold · ls -la ~/SomeFolder"). A turn answering
outside text (a "When…" routine's items, or anything carrying their taint
through `message_agent` or a room) at Steady stays there; at Go
hard it keeps Bold with the extra outside-text asks above (network
writes, packages fetched by name).

**After outside content, sending and new code ask** (`agents/exposure.rs`).
The first time a turn reads something from outside this Mac — a web page or
search result (WebFetch, WebSearch, Codex's web search, `curl` / `wget` to
anything but `localhost`), issue or pull request comments (`gh issue view
--comments`, `gh pr view --comments` or `--json …comments…`, `gh api
…/comments|reviews|issues|contents|files|logs…`), a cloned repository, mail,
chat or documents through a connection (a claude.ai connector, or on Codex
the ChatGPT apps it serves as `codex_apps`), or a page in the browser that
isn't this Mac's own (a script's answer from `javascript_tool` included, on a
tab the user already had open too, and the agents' browser and "Your Chrome"
the same as Claude in Chrome) — the turn is marked, and for the rest of it two
things ask on a card even at
Bold (`autoallow::after_outside_asks`): **sending to the network** beyond
a read, to anywhere but this Mac (a `curl` body, form or upload, a non-GET,
`wget --post-*`, a `gh` write, `git push`, `ssh` / `scp` / `rsync` / `nc`,
mail), and **running a package new to the project** (above). Nothing else
changes: reading and clicking in the browser, local work, builds, project
installs and network reads go on as before. Its timeline says so once:
"Asking before it sends anything or runs a new package, because it read
outside content" (at Bold, in a turn not already capped). Cards from such
a turn record `fromOutside`, so a later sweep judges them at Use good
judgement. Marks come from every call `mcp::decide` lets through, every call
through the connection relay, and every tool call in the engine's stream
(calls it runs without asking). The mark lasts **the conversation**, not the
turn (`outside.json` in the agent's home, tied to the engine session; cleared
by Start fresh or a new conversation), since the outside text stays in it:
the next turn resumes the same context, and a routine or another agent's
request in it could act on an instruction planted in what was read. Only
sends and new packages ask; local work, `gh` reads and renders never do.

**Pull requests and runs, by author** (`exposure::by_author`). A fork's pull
request is the classic way in, but most of an owner's reads are of their own
work, so a pull request's or issue's own text (`gh pr view`, `gh issue view`,
`gh api …/pulls/N` or `…/issues/N`), a pull request's diff (`gh pr diff`) and a
run's log (`gh run view --log`, `--log-failed`) are judged from what came
back, in the engine's stream: every author the output names (`author:` header
lines, the top-level `author` / `user` login of JSON) must be the account `gh`
is signed in as here (`hosts.yml`, no network). Anything less marks, failing
safe: an output naming no author (`--json title`), someone else's, an unknown
account, a diff of a pull request not first seen to be the owner's (a view of
the same number proves it), a run's log (it names no author), or a call whose
output never came (marked when the next turn starts). `--json` asking only for
status fields (`state,statusCheckRollup`) reads no one's words and doesn't
count. A body can add a name to the output but never remove its real author's
line, so it can't pass for the owner's.

**Other programs that fetch** (`autoallow::command_reads_outside`). Beside
`curl` / `wget`: `python -c` / `python3` with `urllib`, `requests`, `httpx`,
`http.client`, `socket`, `imaplib`…; `node -e` / `bun` / `deno` with `fetch`,
`http(s).get`, `axios`…; `ruby -e` with `net/http`, `open-uri`…; `perl -e` with
`LWP`, `HTTP::Tiny`…, as inline code, `<<<` text or a here-document. Every
address the code writes out decides (this Mac's own doesn't count); with none
(a variable), only one naming `localhost` is local. Reading Mail or Messages
on this Mac counts whatever does it: `sqlite3 ~/Library/Messages/chat.db`,
`cat …/Library/Mail/…`, `osascript` telling Mail, Messages or Outlook. **This is
a denylist, and a denylist can't be complete**: a script file (`python3
fetch.py`), a library not listed, a compiled program, `xh` / `httpie`, or
`git fetch` then `git log` aren't seen. It narrows the common ways in; the
outside-text cap and the network-write asks are what hold when it misses.

**Notes the app queues are not the user asking.** A late Allow, a card
answered (login, settings, hand-off, secret), a
crossover's run again, a preview fix: each is queued as
`runner::From::App`. The turn runs (it owes no agent and starts the hop chain
over) but never counts as the user's own request: no `answering_user` (so no
Go hard `direct`, no `use_account` without a card, no relayed approval, no
expired card lifted), no `users_words`, no typed words for
`remember_permission`. Only what the user sends in the chat, desk or phone
(`enqueue_user`), is `From::User` (`app_note_runner_tests.rs`).

**The rule for the owner's own requests.** The mark never raises cards for
the owner's own direct request at Bold or Unleashed: in a turn answering
the user's own message in this agent's chat (not a routine, a check-in, a room,
another agent's request, outside text or a note the app queued, alone or in the
same turn as the user's message; `runner::users_message_alone`), the mark
narrows to what Unleashed keeps after outside content
(`autoallow::outside_mark_asks`): **raw data leaving for another host**
(`go_hard::moves_data_off_mac`: a `curl` body or upload, `ssh`, `scp`,
`rsync`, `nc`…) and **packages new to the project**. Pushes and `gh` writes
still follow the level itself (Bold asks for them anyway). Every other
turn in the conversation (a routine, a delegated request) keeps the full
guard above. Before, the Chief reading x.com once made every later network
write in the conversation ask, including what the owner asked for directly.
Imported
conversations never reach a turn directly: they go through the sealed
interview and one review card (docs/remote-access.md, "Importing agents as a
conversation").

**Cards already open.** On launch and whenever the level changes,
`mcp::sweep_auto_allowed` answers open permission cards the level now covers,
with a receipt line in the chat ("Allowed automatically — Bold · …"),
through the same path as a late Allow (a waiter is woken; otherwise the exact
call is granted once). Each new card records whether its turn answered
outside text (`Approval.fromOutside`); a card without that record, or from
such a turn, is judged at Steady and doesn't wake its agent.
Logins, secure input, session questions and import cards are never answered.
