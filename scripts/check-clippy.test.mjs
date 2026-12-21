import assert from 'node:assert/strict';
import test from 'node:test';

import { byLint, lowered, more } from './check-clippy.mjs';

const warning = (code) =>
  JSON.stringify({
    reason: 'compiler-message',
    message: { level: 'warning', code: code && { code }, rendered: code ?? 'summary' },
  });

test('counts warnings by lint and skips everything else', () => {
  const output = [warning('a'), warning('a'), warning('b'), warning(null), 'text', ''].join('\n');
  assert.deepEqual(byLint(output), { a: ['a', 'a'], b: ['b'] });
});

test('one more of a lint fails, a lint never seen before too', () => {
  assert.deepEqual(more({ a: ['', ''], b: [''] }, { a: 2 }), ['b']);
  assert.deepEqual(more({ a: ['', '', ''] }, { a: 2 }), ['a']);
});

test('a recorded count only falls, and leaves at none', () => {
  assert.deepEqual(lowered({ a: [''], b: ['', '', ''] }, { a: 2, b: 2, c: 1 }), { a: 1, b: 2 });
});
