import { describe, expect, it } from 'vitest';
import type { Agent, AgentMessage } from './agents';
import {
  answersHere,
  cardReason,
  cardTitle,
  catchItems,
  expiredCards,
  entryCard,
  leftCount,
  withLater,
  withRoomCards,
  type CatchItem,
} from './catchUpDesk';

const agent = (id: string) => ({ id, name: id }) as Agent;
const ask = (id: string, ts: number, over = {}) =>
  ({
    id,
    ts,
    kind: 'approval',
    approval: { requestId: id, title: 't', detail: '', status: 'pending', ...over },
  }) as unknown as AgentMessage;

describe('catchItems', () => {
  it('goes newest request first, then turns that did not finish', () => {
    const items = catchItems([
      { agent: agent('a'), approvals: [ask('m2', 20)], failure: null },
      { agent: agent('b'), approvals: [], failure: { id: 'f', ts: 5 } as AgentMessage },
      { agent: agent('c'), approvals: [ask('m1', 10)], failure: null },
    ]);
    expect(items.map((i) => i.key)).toEqual(['m2', 'm1', 'failed:b']);
  });
  it('puts the card an agent is blocked on right now ahead of every older one', () => {
    const waiting = (id: string) =>
      ({ id, name: id, status: { state: 'waiting' } }) as unknown as Agent;
    // 90 days-old cards from the Chief, and two fresh ones blocking live jobs.
    const stale = Array.from({ length: 90 }, (_, i) => ask(`old${i}`, 1000 + i));
    const items = catchItems([
      { agent: agent('chief'), approvals: [...stale, ask('chief-new', 5000)], failure: null },
      { agent: waiting('fisher'), approvals: [ask('f-old', 900), ask('f', 9000)], failure: null },
      { agent: waiting('janitor'), approvals: [ask('j', 9500)], failure: null },
    ]);
    expect(items.slice(0, 4).map((i) => i.key)).toEqual(['j', 'f', 'chief-new', 'old89']);
    // Its older card is just another open one, newest first among the rest.
    expect(items[items.length - 1].key).toBe('f-old');
  });
  it('lists no answered card', () => {
    const done = ask('m', 1, { status: 'allowed' });
    expect(catchItems([{ agent: agent('a'), approvals: [done], failure: null }])).toEqual([]);
  });
});

describe('Later', () => {
  const items = catchItems([
    { agent: agent('a'), approvals: [ask('1', 1), ask('2', 2), ask('3', 3)], failure: null },
  ]);
  it('moves it to the back, and is not counted as left', () => {
    expect(withLater(items, ['1']).map((i) => i.key)).toEqual(['3', '2', '1']);
    expect(leftCount(items, ['1'])).toBe(2);
    expect(leftCount(items, ['1', '2', '3'])).toBe(0);
  });
});

describe('answersHere', () => {
  it('answers a plain request, and sends a sign-in or a key to its chat', () => {
    expect(answersHere(ask('x', 1))).toBe(true);
    expect(answersHere(ask('x', 1, { secret: {} }))).toBe(false);
    expect(answersHere(ask('x', 1, { login: {} }))).toBe(false);
    expect(answersHere(undefined)).toBe(false);
  });
});

describe('withRoomCards', () => {
  it('counts a card asked for in a room, which the agent’s own chat doesn’t hold', () => {
    const acme = agent('acme');
    const roomCard = { ...ask('r1', 5), room: 'pricing' } as AgentMessage;
    const groups = withRoomCards(
      [{ agent: acme, approvals: [], failure: null }],
      new Map([['acme', [roomCard]]])
    );
    expect(catchItems(groups).map((i) => i.key)).toEqual(['r1']);
  });

  it('adds each card once, oldest first, and leaves other agents alone', () => {
    const acme = agent('acme');
    const own = ask('a1', 3);
    const groups = withRoomCards(
      [
        { agent: acme, approvals: [own], failure: null },
        { agent: agent('mail'), approvals: [ask('m1', 1)], failure: null },
      ],
      new Map([['acme', [ask('r1', 2), own]]])
    );
    expect(groups[0].approvals.map((m) => m.id)).toEqual(['r1', 'a1']);
    expect(groups[1].approvals.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('entryCard (the entry’s hero, option A)', () => {
  const item = (id: string, agentId: string, ts: number) =>
    ({ key: id, agent: agent(agentId), message: ask(id, ts), ts }) as CatchItem;

  it('is nothing when nothing waits (the All caught up line instead)', () => {
    expect(entryCard([], 0)).toBeNull();
  });

  it('with several: the count, from how many agents (no time estimate), Start, and the list', () => {
    const card = entryCard([item('a', 'lead', 1), item('b', 'mail', 2), item('c', 'lead', 3)], 0)!;
    expect(card).toMatchObject({
      state: 'many',
      title: '3 things need you',
      sub: 'From 2 agents',
      action: 'Start catching up',
      list: true,
    });
    expect(card.agents.map((a) => a.id)).toEqual(['lead', 'mail']);
  });

  it('with one: who it is from, Review it, and the one row under it', () => {
    expect(entryCard([item('a', 'lead', 1)], 0)).toMatchObject({
      state: 'one',
      title: '1 thing needs you',
      sub: 'From lead',
      action: 'Review it',
      list: true,
    });
  });

  it('mid-run: what is left, how many done, Continue, and how far through', () => {
    expect(entryCard([item('b', 'mail', 2), item('c', 'scout', 3)], 1)).toMatchObject({
      state: 'midRun',
      title: '2 left',
      sub: '1 done · from 2 agents',
      action: 'Continue',
      list: true,
      progress: 1 / 3,
    });
  });
});

describe('cardTitle', () => {
  const card = (over: Record<string, unknown>) => ask('x', 1, { title: 'Run a command', ...over });
  it('says what a plan does: its first action, and how many more', () => {
    const plan = {
      actions: [
        {
          kind: 'push',
          target: 'r',
          summary: 'Push the branch with your 12 corrected /with pages',
        },
        { kind: 'pull_request', target: 'r', summary: 'Open the PR' },
      ],
    };
    expect(cardTitle(card({ title: 'Do these under your name?', plan }))).toBe(
      'Push the branch with your 12 corrected /with pages +1 more'
    );
  });
  it('takes a command card’s action from its summary, its reason apart', () => {
    const m = card({
      summary: 'Run the script grab.sh in the scratchpad folder — crop the frames',
    });
    expect(cardTitle(m)).toBe('Run the script grab.sh in the scratchpad folder');
    expect(cardReason(m)).toBe('crop the frames');
  });
  it('falls back to the title, and never shows a raw tool call', () => {
    expect(cardTitle(card({}))).toBe('Run a command');
    expect(cardTitle(card({ summary: '{"command":"ls"}' }))).toBe('Run a command');
  });
  it('gives no two of a run of plans the same words', () => {
    const plans = ['Push branch a', 'Push branch b'].map((summary) =>
      cardTitle(card({ plan: { actions: [{ kind: 'push', target: 'r', summary }] } }))
    );
    expect(new Set(plans).size).toBe(2);
  });
});

describe('expiredCards', () => {
  it('lists cards the app closed, newest first, after the last Clear, never answered ones', () => {
    const lines = {
      a: [
        ask('e1', 10, { status: 'expired' }),
        ask('e2', 30, { status: 'expired' }),
        ask('no', 40, { status: 'denied', answeredFrom: 'desk' }),
        ask('open', 50),
      ],
      b: [ask('e3', 20, { status: 'expired' }), ask('e1', 10, { status: 'expired' })],
    };
    expect(expiredCards(lines, 0).map((m) => m.id)).toEqual(['e2', 'e3', 'e1']);
    expect(expiredCards(lines, 20).map((m) => m.id)).toEqual(['e2']);
  });
});
