import assert from 'node:assert/strict';
import test from 'node:test';

import { below, byArea } from './check-coverage.mjs';

const file = (covered, total) => ({
  lines: { covered, total },
  branches: { covered: total, total },
});
const summary = { total: file(1, 1), '/r/src/lib/a.ts': file(1, 4), '/r/src/lib/b.ts': file(5, 6) };

test("adds up an area's own files", () => {
  assert.deepEqual(byArea(summary, ['src/lib']), { 'src/lib': { lines: 60, branches: 100 } });
});

test('names what fell below its floor, and nothing else', () => {
  const areas = byArea(summary, ['src/lib']);
  assert.deepEqual(below(areas, { 'src/lib': { lines: 60, branches: 90 } }), []);
  assert.equal(below(areas, { 'src/lib': { lines: 61, branches: 90 } }).length, 1);
});

test('an area whose files moved away fails rather than passing on nothing', () => {
  assert.equal(below(byArea(summary, ['src/gone']), { 'src/gone': { lines: 1 } }).length, 1);
});
