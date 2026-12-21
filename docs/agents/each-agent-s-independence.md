# Each agent's independence (`src-tauri/src/agents/on_its_own.rs`)

"What can this agent do without asking me?", answered in one calm view from
the app's own stores, never inferred (the gap: Grok Bot's plain-language
"Allow automatically" list; ours was spread over the slider, Permissions,
chat lines, in-memory plan grants and What it can reach). `view` reads, for
one agent: its level (its own or the team's) and the slider's line for it
(a test holds the words equal to `independence.ts`); what always asks (the
floor line, plus the exact-text switch when on); and every standing item in
plain words: Always allow rules chosen on a card, rules remembered from chat
(its own and the team's, with the quote), live plan grants with their end
(`plan_grant::held_by`, so grants now carry an id), app connections with
read / read-and-asks, its browsers (Claude in Chrome, Your Chrome, the
agents' own), the accounts its turns spend (shown, never
changed here: unpinning would widen it).

**Narrowing only.** Each item carries the narrows offered for it (`Narrow`:
forget a rule, end a plan for everyone holding it, remove an app or drop it
to read only, browser off, exact text on for Slack's "Ask first").
`narrow` applies one only when the agent's current view offers it, so a
stale or forged request (another agent's rule, a "give") is refused and
nothing here can widen; giving stays on cards and in Settings. Applied at
once, with a line in the agent's chat ("Taken back: Run npm test. It asks
again."); a team rule is taken back through the Chief.

**Where.** The agent's … and right-click menus ("Independence…", a view
titled "<Agent>'s independence"), ⌘K "<Agent>'s independence" per agent and
"Each agent's independence…", Settings → Independence (under the team's
slider: rules every agent shares, each agent opening in place), the phone's
agent sheet ("Without asking, beyond its level") and Settings
(`agents.onItsOwn`, `agents.onItsOwnTeam`, `agents.onItsOwnNarrow`, the last
audited, unknown narrow shapes refused at the router). Agents read the same
source with `what_it_does_on_its_own` (itself always; a teammate or the
team for the Chief). Words: item text from Rust, headings and
buttons in the protocol's `onItsOwn.ts`.

**Not verified.** No live engine turn has called the tool; the browser line
reads the switches, not whether Chrome is connected right now.
