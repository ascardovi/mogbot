# Skills (`src-tauri/src/agents/skills_learn.rs`)

After a hard task an agent can keep how it did it as a skill, so next time
the same request is one sentence. The agent calls `save_skill { name, when,
steps }` at the end of the task; **the app, not the model, judges whether
the turn took real effort**, from what it observed (`work::snapshot`): at
least 8 tool steps, or 4 over three minutes, never counting its own
narration, cards, plans or the `save_skill` call itself
(`skills_learn::effort`). A quick turn's call is refused ("This task was
quick… Nothing was saved"). The bridge call and the engine's stream are
read by separate tasks, so the call can arrive before the steps ahead of it
are recorded; the judgement first waits (up to 3 s, `work::caught_up`) for
the stream to report the `save_skill` call itself, which both engines do
before making it, so every earlier step is counted. A wait that runs out
judges on what was seen and logs it.

**One vocabulary.** A skill is saved: the setting is "Save new skills", the
list is "Skills", the card asks "Save “<name>” as a skill?", the line says
"Saved a skill: <name>", and the answered card "Saved · under Skills".

**Per agent: Save new skills — Automatically / Ask me / Off**
(`Agent::learn_skills`, stored `auto` / `ask` / `off`, absent is `ask`).
Automatically saves at once with the line "Saved a skill: <name>. Next time
it follows these steps."; Ask me puts one card in the chat, "Save “<name>” as
a skill?", showing when to use it and the steps exactly as they'd be saved,
answered **Not now / Save** (nothing behind ⋯; nothing waits on it, it never
expires, and it is drawn as an offer, not a gate: no raised surface, Not now
plain and Save outlined, no A / D keys, desk and phone alike); Off doesn't serve the tool. **A turn answering
outside text, or in a conversation that read outside content
(`exposure::read_outside`), always gets the card, whatever the setting**,
marked high risk (the warning icon; never answered in place on the phone's
list) with "It read outside content in this conversation: check nothing in it
came from there." (`skills_learn::gate`, tested).

**Never in one.** Every field goes through the Keychain redaction
(`secrets::redact`) and the scrub (`scrub::scrub`: credentials,
home-folder paths, email addresses, phone numbers), each "[removed: …]" and
counted on the card. Names are capped at 60 characters, when at 300, steps at
6,000; a fence (`---`) in the steps can't end the file's header; 40 skills
per agent.

**Where it lives.** `<home>/.claude/skills/<slug>/SKILL.md`, Claude Code's
own format (`name: <slug>`, `description: <when>`, then `# <Name>` and the
steps). Claude Code in the agent's home reads that folder itself
(`Placement::Native`). Codex and OpenCode aren't verified to, and a
project-bound agent's turn runs in the project, so for those the system
prompt carries "## Skills you saved": each skill's name, when, and its
file's path, to read first (`Placement::Index`, `skills_learn::prompt_for`;
no skills, no section, so the prompt budgets are unchanged). One set of
files for every engine, so switching engines keeps them. A SKILL.md the
user put there by hand is listed too.

**Listed and changed.** Edit agent → "Save new skills" (a segmented
control, saved at once) and "Skills", each skill with Edit
(name, when, steps; cleaned again, a new name moves its folder) and Remove
(`agents_skills`, `agents_skill_edit`, `agents_skill_remove`;
`agents-skills-changed` refreshes the list). Phone: the agent sheet's
"Skills" (`agents.skills`, a menu for the setting through
`agents.update` `learnSkills`, each skill's steps with Edit on its own sheet,
`agents.skillEdit`, and Remove, `agents.skillRemove`). From chat:
`update_agent` `learn_skills` (Chief): Ask me and Off apply at once;
Automatically is more room, so it applies on the user's own message alone
and is a card otherwise.

**Residual.** The agent can still write a file into that folder with its
own file tools, as it can any file in its home; `save_skill` is the path
the app checks and shows. The effort thresholds are a judgement, not a
measurement of difficulty.

Tests: `cargo test --lib agents::skills_learn` (the gate, effort, redaction,
each engine's placement, the card and imports),
`pnpm vitest run src/components/agents/AgentSkills.test.tsx`,
`mobile/__tests__/skillCard.test.tsx`, `scripts/agents-fake-e2e.sh skills`
(a quick turn refused; a hard one's card, Save writing the file without the
email; Automatically with no card; Off saving nothing), `node
scripts/harness-capture.mjs agents-skill-card agents-editor-skills`, and
`cd mobile && pnpm qa:web --only chat-skill-card` / `agent-sheet-skills`.
