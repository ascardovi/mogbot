import { describe, expect, it } from 'vitest';
import { approvalOutcome, outcomeLine, type Answerable } from './approvalOutcome';

const line = (card: Answerable) => outcomeLine(approvalOutcome(card, 'Finn'));
const kind = (card: Answerable) => approvalOutcome(card).kind;

describe('approvalOutcome', () => {
  it('says a plain answer plainly', () => {
    expect(line({ status: 'allowed' })).toBe('Allowed');
    expect(line({ status: 'denied' })).toBe('Declined');
    expect(line({ status: 'pending' })).toBe('');
    expect(kind({ status: 'pending' })).toBe('waiting');
  });

  it('tells nobody answered from closed by the app', () => {
    expect(line({ status: 'expired' })).toBe('Not answered in time');
    expect(line({ status: 'expired', expiry: 'moved_on' })).toBe('Expired');
    expect(line({ status: 'expired', expiry: 'no_answer' })).toBe('No answer');
    expect(line({ status: 'expired', expiry: 'maybe_later' })).toBe('Maybe later');
    const aside: Answerable = { status: 'expired', setAside: 'Set aside: nothing ran.' };
    expect(kind(aside)).toBe('set_aside');
    expect(line(aside)).toBe('Set aside · Nothing ran.');
    expect(line({ ...aside, settings: {} })).toBe('Not changed · Nothing ran.');
  });

  it('an unanswered card never reads as answered, whatever else it carries', () => {
    const card: Answerable = {
      status: 'expired',
      choice: 'Yes',
      note: 'use pnpm',
      answeredFrom: 'phone',
      alwaysAllowed: true,
      always: { label: 'git status', kind: 'command' },
      gate: { done: 1, total: 3 },
    };
    expect(line(card)).toBe('Not answered in time');
  });

  it('names a rule, a note, a pick and where it was answered', () => {
    const always = { label: 'git status', kind: 'command_prefix' };
    expect(approvalOutcome({ status: 'allowed', alwaysAllowed: true, always })).toEqual({
      kind: 'allowed',
      word: 'Always allowed',
      detail: 'git status',
      code: true,
    });
    expect(
      line({ status: 'allowed', alwaysAllowed: true, always: { ...always, said: 'always' } })
    ).toBe('Allowed by your rule · git status');
    expect(line({ status: 'denied', note: 'use pnpm' })).toBe('Declined · “use pnpm”');
    expect(line({ status: 'allowed', choice: 'Yes, proceed' })).toBe('Allowed · Yes, proceed');
    expect(line({ status: 'allowed', answeredFrom: 'phone' })).toBe('Allowed on your phone');
  });

  it('says what an answer meant for the kind of ask', () => {
    const gate = { done: 2, total: 4 };
    expect(line({ status: 'allowed', gate })).toBe('Going ahead · step 3 of 4 is running');
    expect(line({ status: 'denied', gate })).toBe('Stopped after step 2 · the rest didn’t run');
    expect(line({ status: 'allowed', plan: {} })).toBe(
      'Allowed · each step runs without asking for an hour'
    );
    expect(line({ status: 'allowed', settings: {} })).toBe(
      'Changed · from each agent’s next message'
    );
    expect(line({ status: 'allowed', handoff: {} })).toBe(
      'Saving to memory · Finn is keeping it and briefing your agents'
    );
    expect(line({ status: 'denied', handoff: {} })).toBe('Ignored · nothing was saved');
    expect(line({ status: 'denied', front: { site: 'x' } })).toBe('Not now');
  });
});
