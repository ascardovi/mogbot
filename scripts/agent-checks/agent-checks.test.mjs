import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

import { plan, tail } from './checks.mjs';
import { refusal, targets } from './guard.mjs';

const names = (files) => plan(files).map(([name]) => name);

test('nothing changed, nothing to run', () => {
  assert.deepEqual(plan([]), []);
});

test('a TypeScript change gets formatting, lint and types, plus the ratchets', () => {
  assert.deepEqual(names(['src/a.tsx']), [
    'file sizes',
    'swallowed errors',
    'CSS tokens',
    'formatting',
    'lint',
    'types',
  ]);
});

test('a Rust change gets rustfmt and the ratchets, not the TypeScript checks', () => {
  assert.deepEqual(names(['src-tauri/src/agents/runner/sending.rs']), [
    'file sizes',
    'swallowed errors',
    'Rust formatting',
  ]);
});

test('only the end of a long failure is kept', () => {
  const long = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
  const kept = tail(long, 5).split('\n');
  assert.equal(kept.length, 6);
  assert.equal(kept.at(-1), 'line 99');
});

test('the baselines and generated files are refused, other files are not', () => {
  assert.match(refusal('scripts/file-size-baseline.json'), /only go down/);
  assert.match(refusal('docs/design-system.generated.md'), /generated/);
  assert.equal(refusal('src/components/agents/AgentChat.tsx'), null);
});

test('the guard reads the paths of Edit, Write and NotebookEdit', () => {
  assert.deepEqual(targets({ tool_input: { file_path: 'a.ts', old_string: 'x' } }), ['a.ts']);
  assert.deepEqual(targets({ tool_input: { notebook_path: 'n.ipynb' } }), ['n.ipynb']);
  assert.deepEqual(targets({}), []);
});

test('as a hook, the guard prints a deny for a baseline and nothing otherwise', () => {
  const hook = (file) =>
    execFileSync('node', ['scripts/agent-checks/guard.mjs'], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_input: { file_path: file } }),
      encoding: 'utf8',
    });
  const denied = JSON.parse(hook('scripts/clippy-baseline.json'));
  assert.equal(denied.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(hook('src/lib/agents.ts'), '');
});
