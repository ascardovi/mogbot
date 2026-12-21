# Blocks: the right UI at the right moment (`src-tauri/src/agents/blocks.rs`)

An agent can answer with UI, not just prose: `show` posts one message whose
blocks are drawn from data on the desk (`components/agents/blocks/`) and the
phone (`mobile/src/components/blocks/`), from the same types and maths
(`packages/companion-protocol/src/blocks.ts`). Thirteen kinds:

| Kind | For | Answers? |
|---|---|---|
| `chart` (line, bar grouped/stacked, area, pie, donut, sparkline) | numbers over time, categories, parts of a whole | no |
| `table` | records: sortable, numbers right-aligned, eight rows then "Show all" | no |
| `metrics` | a few headline numbers: value, delta (its direction in words and an arrow, coloured by whether that way is good), an optional sparkline | no |
| `facts` | label / value details | no |
| `checklist`, `steps` | progress | no |
| `comparison` | 2–3 options side by side, each with "Pick this" | yes |
| `choices` | a quick decision: buttons that send words | yes |
| `form` | several details at once: text, long text, choice, date, number | yes |
| `links` | chips with the domain; nothing is fetched | no |
| `callout` | info / warning / success, with its icon and a word | no |
| `code` | code, or a diff (`language: "diff"`) | no |
| `image` | one of the agent's own image files, copied into the chat | no |

**Data only.** The Mac checks every block before anything is kept
(`blocks::parse`, `blocks_tests.rs`): a known kind and its fields, limits (8
blocks and 96 KB a message, 8 series, 120 points or 40 bars, 200 rows × 8
columns, 4 images), finite numbers, labels that line up with values, http(s)
links with no credentials, and **no HTML anywhere** (a block's strings are
drawn as text; `code` is shown verbatim). A form that asks for a password, key,
token, card number, a one-time or verification code, or the like (in a
field, its title or its button; read through zero-width characters and
Cyrillic or Greek lookalikes, `as_read`) is refused with "use
request_secret": secrets keep their masked card, and a code for a site is
the user's to type there. An image is only a file in the agent's own folder,
copied in and checked to be an image, as `share_file` does.

**Fallback.** Every block has a plain-text `summary` (the agent's, or made
from its data), and the message's `text` is the intro plus every summary: what
an older phone shows, what search finds, what Copy copies, and what the next
engine session reads back. Messages keep `blocks` as JSON (`v: 1`), so a kind
from a newer build never makes a message unreadable; a client that doesn't
know the version or a kind draws the text instead (`readBlocks`).

**Answers are the user's words.** A choice, Pick this or a form sends the
user's own message through the ordinary send (`formReply` is one "Label:
value" line each), so independence, approvals and plan grants are exactly as
for anything typed. One exception: a button whose `reply` isn't what it
shows (a choice labelled "Not now" that sends "Yes, approve it"; a Pick
this whose reply isn't "Let's go with <name>.") still sends those words,
but they don't count as typed (`blocks::unseen_answer`,
`commands::agents::unseen_block_answer`): they answer no open card
(`typed_answer`), grant no plan and make no rule (`remember_permission`).
Once the user has said anything after the blocks
(`answerAfter`), they show the answer and send nothing again. Blocks posted in
a turn answering outside text carry `fromOutside`: a tap only puts the words
in the composer, with a line saying why, and nothing sends until the user
does. The agent is told to stop and wait after asking.

**Look.** Records and notes in a row (two or more of facts, table,
checklist, steps and callout, `blockRuns`) share **one card**, a section
each split by a hairline, so the morning brief reads as one page rather
than a pile of boxes; charts, tiles, links, code and anything answerable
stand alone. A table's short columns (times, names, numbers:
`shortColumns`) never break a cell over two lines and a number's header
sits over its digits; on the phone a table fits its card first (headers
wrap at their words, long text wraps down to a floor) and scrolls sideways
only when that still can't fit, and a facts block whose labels or values
are long stacks each label over its value. Charts follow the dataviz rules: one categorical palette of eight,
drawn from the agent key colourways (blue, orange, teal, mustard, pink, green,
violet, brick), stepped per theme and validated as a set (lightness band,
chroma, adjacent colour-blind separation; `--chart-series-1…8`, the phone's
`theme.ts` the same values); 2px lines, bars at most 24px with a rounded data
end, 2px surface gaps, a hairline grid, one axis style, a legend only for two
or more series, the end of a single line labelled, a crosshair and tooltip on
hover or arrow keys (tap on the phone), and "Show the numbers" for the table
view. Comparison, choices and form answers are neutral (`strong` /
`secondary`), never the accent; "Recommended" is a neutral ring.

**Teaching the agents.** The tool description carries each kind's fields and
an example; the system prompt has one line ("Show, don't describe…"), which
took the prompt budgets to 13,500 / 14,100 / 17,500. Where a built-in flow
has numbers, it asks for them as blocks: `usage_overview`'s description
(each account's used share as metrics, a bar chart to compare), and a
routine's wake prompt ("numbers, records or progress as `show` blocks").
The morning brief is blocks without a model ("Morning brief").

End to end: the fake-engine scenario `blocks` (`examples/agents_fake`) runs
a turn whose `show` carries metrics, a chart, a table and a choice, checks
the kept message, its text fallback and the receipt, answers the choice as
the user's message, and compares both messages with
`packages/companion-protocol/src/blocks-turn.json`
(`AGENTS_FAKE_WRITE_FIXTURES=1` rewrites it), which the desk's and the
phone's tests draw and answer. `real-blocks` runs the same ask on the real
Claude Code (`AGENTS_REAL_CLAUDE=<path>`; never in the default run): the
app's state stays in the throwaway HOME, Claude Code runs on the real one
for its sign-in, and the run's transcript folder is removed once read. On
its first live run (Claude Code 2.1.322, 2026-11-10) the model called `show`
first try with a valid table and choices, then added a bubble repeating the
question ("Tap a fruit above"), and again ("I put up a table with…") with
the receipt saying to end the turn with no more text. So once a live turn's
`show` asks (`blocks::asks`, `runner::note_blocks_asked`), the turn's
further words go in "What it did" as notes and the question stays the
chat's last word; the scenario `blocks` holds this. Only words read after
the `show` call itself fold (`blocks::is_call`, recognised from each
engine's own event: Claude Code's `tool_use`, Codex's `mcp_tool_call` /
`mcpToolCall`, OpenCode's `app_show`): the bridge hears the call as soon as
the engine makes it, maybe before the runner has read what the engine wrote
just before, and that is the chat's. The `parity-*` scenarios hold it on
every engine.

A `show` that asks nothing (usage tiles) drew the same habit: a closing
second bubble ("That's everything there is to show for now.") or one saying
again what the tiles said, and a prompt rule didn't stop it. So a line read
after any `show` that only restates or closes it also goes in "What it did"
(`blocks::restates`, against every summary the turn has shown,
`blocks::note_shown`). The test is conservative: at most 200 characters and
two lines, no question, link or code, every number in it shown, and every
word either shown or a closing word ("that's", "all", "here's", "now"…).
"You've used 62% of your weekly limit; it resets Friday." under tiles saying
so folds; "I'd switch the Researcher to your second account" stays. The
`parity-*` scenarios hold both sides on every engine.

Harness: `agents-blocks-*` (numbers, a chart's tooltip, a sorted table, more
charts, deciding, a form left empty, progress, answered, outside text).
`agents-blocks-brief*` (the morning brief) and `agents-blocks-in-chat*` (blocks among bubbles, a result card and “What it did”), each at 1280 and 760.
Phone: the qa:web shots `blocks-chat-*`, `blocks-brief-*` (a hidden “Brief” agent) and `blocks-tooltip-*` (a hidden "Blocks" agent in the mock Mac, `mobile/dev/mock-blocks.ts`). One question per message: a `show` with two of choices, comparison or form is refused, since the next message answers it.

## Questions: the engines' own, and quick replies (`agents/question.rs`, `proseChoices.ts`)

When an agent needs a decision with a few possible answers, the user taps
one. Three layers, the engine's own first:

1. **The engine's question tool.** Claude Code's `AskUserQuestion` reaches
   the permission prompt tool (`mcp::approve`); Codex's `request_user_input`
   is an app-server request, switched on outside plan mode with
   `-c features.default_mode_request_user_input=true` (`codex_app::args`).
   Each question is posted as an ordinary `choices` message (the options'
   descriptions above it; "Pick one, or type several" for a multi-select),
   and the call waits in the same turn, with the agent "waiting" and a
   push to the phone. The user's next message in that conversation, a
   tapped choice or anything typed (the "Other" answer), is the answer
   (`commands::agents::send_in`): it goes back as the tool's result
   (Claude: `updatedInput.answers`, question text → answer; Codex:
   `{answers: {id: {answers: [..]}}}`) and starts no turn. A turn that
   ended (Stop) leaves no waiter that could swallow a message. Past the
   approval wait (240 s) the call returns "not answered yet": the question
   stays in the chat, and a later tap is simply the next message. Blocks
   rules apply unchanged: after outside text a tap stages the words. A
   Codex question marked secret is refused (`request_secret`). Verified with
   real turns: `scripts/agents-e2e.sh plain-question` (Claude, and Codex
   with `AGENTS_E2E_PLAIN_ENGINE=codex`).
2. **OpenCode** offers its `question` tool only to its own apps, not over
   ACP, so its agents ask with `show` choices. The briefing's one line
   (`prompts::BRIEF`) tells every agent to ask that way, its pick first,
   never as prose.
3. **Quick replies under prose.** When the newest message in a chat is an
   agent's reply ending on an obvious question, the desk and the phone draw
   the answers as a choices block under it (`proseChoiceBlocks`, no model
   call): 2-4 short list items right before or after a question standing
   alone; "…: A or B?" with both sides under 40 characters; or a direct
   "Want me to / Should I / Can I / OK to …?" with Yes / No. Anything less
   obvious gets nothing. On 200 real last replies ending in "?", 44 got
   chips and all read right (`proseChoices.test.ts`).
