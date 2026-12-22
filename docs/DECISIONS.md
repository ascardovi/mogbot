# Decisions

Settled questions, newest first, one line each with its date. Don't reopen one without new evidence; if you do, add a new line rather than editing the old one.

- 2026-12-22 · Checks run inside the coding loop: `node scripts/agent-checks/checks.mjs` before work is called done, wired as a Claude Code Stop hook. Baselines are never raised by hand.
- 2026-12-21 · Quality numbers only go down: file size (1,200 lines), swallowed errors, clippy warnings and coverage are recorded, and a change may not make them worse.
- 2026-12-21 · The whole-conversation tests (`scripts/agents-fake-e2e.sh`) run in CI, each scenario on its own, three times.
- 2026-12-21 · Ship Studio's project and website tools are a core part of Mogbot: never cut, always held to the same checks.
- 2026-12-21 · No rewrite. Big files are split one at a time, behind the existing tests, moving code and changing behaviour in separate PRs.
- 2026-11-24 · User-facing copy says "computer", not "Mac".
