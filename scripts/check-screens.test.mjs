import assert from 'node:assert/strict';
import test from 'node:test';

import { normalise, shownCount, untruths, verdict } from './check-screens.mjs';

test('what differs between two runs of the same screen is taken out', () => {
  const a =
    '<div id="_r_1a_" style="opacity:0.4" data-entering="true">Hi <img src="blob:http://x/1"></div>';
  const b = '<div id="_r_9z_" style="opacity:1">Hi <img src="blob:http://x/2"></div>';
  assert.equal(normalise(a), normalise(b));
  assert.notEqual(normalise('<p>Hi</p>'), normalise('<p>Bye</p>'));
});

test('a screen is the same, changed, drawn differently, new or gone', () => {
  const s = { markup: 'm', pixels: 'p' };
  assert.equal(verdict(s, { ...s }), 'same');
  assert.equal(verdict(s, { markup: 'm2', pixels: 'p' }), 'changed');
  assert.equal(verdict(s, { markup: 'm', pixels: 'p2' }), 'looks different');
  assert.equal(verdict(undefined, s), 'new');
  assert.equal(verdict(s, undefined), 'gone');
});

test('the numbers the "Needs you" labels show are read the way people read them', () => {
  assert.equal(shownCount('Needs you · 3'), 3);
  assert.equal(shownCount('Needs you · nothing right now'), 0);
  assert.equal(shownCount('Needs you 2 need you Ada, Bea'), 2);
  assert.equal(shownCount('Needs you 1 needs you Ada'), 1);
  assert.equal(shownCount('Needs you Nothing right now'), 0);
  assert.deepEqual(shownCount('Needs you 99+ need you Ada, +98'), { atLeast: 99 });
});

test('a capped "99+" is true for 99 or more, and not for fewer', () => {
  const capped = (expected) => ({ expected, shown: [{ where: 'the row', text: '99+ need you' }] });
  assert.deepEqual(untruths(capped(100)), []);
  assert.deepEqual(untruths(capped(99)), []);
  assert.deepEqual(untruths(capped(40)), ['the row shows 99+, the data says 40']);
});

test('a number that disagrees with the data is named, an agreeing one is not', () => {
  const truth = (n) => ({
    expected: 2,
    shown: [
      { where: 'the bell', text: `Needs you · ${n}` },
      { where: 'the Needs you row', text: '2 need you' },
    ],
  });
  assert.deepEqual(untruths(truth(2)), []);
  assert.deepEqual(untruths(truth(3)), ['the bell shows 3, the data says 2']);
  assert.deepEqual(untruths(null), []);
});
