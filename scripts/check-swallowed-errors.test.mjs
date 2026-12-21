import assert from 'node:assert/strict';
import test from 'node:test';

import { compare, countSwallowed, lowered } from './check-swallowed-errors.mjs';

test('counts an error dropped without a word', () => {
  assert.equal(countSwallowed('a.ts', 'try { x() } catch {}\ntry { x() } catch (e) { }'), 2);
  assert.equal(countSwallowed('a.ts', 'p.catch(() => {}); q.catch((e) => undefined)'), 2);
  assert.equal(
    countSwallowed('a.rs', 'fs::remove_file(p).ok();\nlet _ = store::update(id, f);'),
    2
  );
});

test('leaves alone one that is handled, logged or explained', () => {
  assert.equal(countSwallowed('a.ts', 'try { x() } catch { /* not there yet */ }'), 0);
  assert.equal(countSwallowed('a.ts', 'p.catch((e) => log(e))'), 0);
  assert.equal(countSwallowed('a.rs', 'store::update(id, f).or_log("x");\nlet _ = tx.send(1);'), 0);
  assert.equal(
    countSwallowed('a.rs', 'fn a() {}\n#[cfg(test)]\nmod tests {\n    x().ok();\n}\n'),
    0
  );
});

test('a count may fall, never rise, and a new file starts at none', () => {
  assert.deepEqual(compare({ a: 2, b: 1 }, { a: 2 }).more, [{ file: 'b', count: 1, was: 0 }]);
  assert.equal(compare({ a: 1 }, { a: 2 }).fewer, 1);
  assert.deepEqual(lowered({ a: 5, b: 1, c: 0 }, { a: 2, b: 3, c: 1, d: 1 }), { a: 2, b: 1 });
});
