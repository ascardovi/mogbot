import { describe, expect, it } from 'vitest';
import type { Agent, AgentMessage } from './agents';
import {
  answersHere,
  catchItems,
  entryCard,
  leftCount,
  withLater,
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
  it('goes oldest request first, then turns that did not finish', () => {
    const items = catchItems([
      { agent: agent('a'), approvals: [ask('m2', 20)], failure: null },
      { agent: agent('b'), approvals: [], failure: { id: 'f', ts: 5 } as AgentMessage },
      { agent: agent('c'), approvals: [ask('m1', 10)], failure: null },
    ]);
    expect(items.map((i) => i.key)).toEqual(['m1', 'm2', 'failed:b']);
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
    expect(withLater(items, ['1']).map((i) => i.key)).toEqual(['2', '3', '1']);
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
