import assert from 'node:assert/strict';
import test from 'node:test';

import { compare, countLines, isProduction, lowered } from './check-file-sizes.mjs';

test('a recorded file has a little room, then fails', () => {
  const baseline = { 'a.ts': 1500 };
  assert.deepEqual(compare({ 'a.ts': 1600 }, baseline).grew, []);
  assert.equal(compare({ 'a.ts': 1499 }, baseline).shrank.length, 1);
  assert.deepEqual(compare({ 'a.ts': 1601 }, baseline).grew, [
    { file: 'a.ts', lines: 1601, ceiling: 1600 },
  ]);
});

test('any other file has the limit itself', () => {
  assert.deepEqual(compare({ 'b.ts': 1200 }, {}).grew, []);
  assert.equal(compare({ 'b.ts': 1201 }, {}).grew.length, 1);
});

test('an update never raises a number, and drops files that are small or gone', () => {
  const baseline = { 'a.ts': 1500, 'b.ts': 1400, 'c.ts': 1300, 'd.ts': 1600 };
  const sizes = { 'a.ts': 1700, 'b.ts': 1250, 'c.ts': 900, 'new.ts': 2000 };
  assert.deepEqual(lowered(sizes, baseline), { 'a.ts': 1500, 'b.ts': 1250 });
});

test("a Rust file's trailing tests aren't counted, code after them is", () => {
  const code = 'fn a() {}\n\n#[cfg(test)]\nmod tests {\n    fn t() {}\n}\n';
  assert.equal(countLines('a.rs', code), 2);
  assert.equal(countLines('a.rs', `${code}fn b() {}\n`), 7);
  assert.equal(countLines('a.rs', '#[cfg(test)]\nuse x;\nfn a() {}\n'), 3);
  assert.equal(countLines('a.ts', 'a\nb\n'), 2);
});

test('tests, fixtures, generated files and the harness are left out', () => {
  assert.ok(isProduction('src-tauri/src/agents/store.rs'));
  for (const f of [
    'src/a.test.tsx',
    'src/harness/scenarios/agents.ts',
    'src-tauri/src/agents/runner/tests.rs',
    'src-tauri/src/agents/tidy_tests.rs',
    'src/a.css',
    'packages/companion-protocol/src/fixtures.gen.ts',
  ]) {
    assert.ok(!isProduction(f), f);
  }
});
