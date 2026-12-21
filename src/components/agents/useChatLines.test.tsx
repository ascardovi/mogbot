import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Agent, AgentMessage, ResultCard } from '../../lib/agents';
import { HELD_ID } from './AgentChatRows';
import { useChatLines, useShownLines } from './useChatLines';
import { newPending } from './useConversationState';

const agent = { id: 'me', name: 'Me', status: { state: 'idle' } } as Agent;
const said = (id: string, extra: Partial<AgentMessage> = {}) =>
  ({ id, agentId: 'me', ts: 1000, kind: 'agent', text: id, ...extra }) as AgentMessage;

describe('useShownLines', () => {
  const show = (
    messages: AgentMessage[],
    sent = [newPending('hi', [])],
    held: string | null = null
  ) => renderHook(() => useShownLines(agent, messages, sent, held)).result.current;

  it('shows what you sent until its message lands, then hands over its key', () => {
    const p = newPending('hi', []);
    expect(show([said('a')], [p]).shown.map((m) => m.id)).toEqual(['a', p.key]);
    const landed = show([said('a'), said('b', { kind: 'user', text: 'hi', ts: p.ts })], [p]);
    expect(landed.shown.map((m) => m.id)).toEqual(['a', 'b']);
    expect(landed.aliases.get('b')).toBe(p.key);
  });

  it('matches two sends of the same words to two messages', () => {
    const [one, two] = [newPending('hi', []), newPending('hi', [])];
    const mine = (id: string) => said(id, { kind: 'user', text: 'hi', ts: two.ts });
    const { shown, aliases } = show([mine('a')], [one, two]);
    expect(shown.map((m) => m.id)).toEqual(['a', two.key]);
    expect(aliases.get('a')).toBe(one.key);
  });

  it('marks a failed send, and puts the dictated one last', () => {
    const p = newPending('hi', [], { failed: true });
    const { shown, failed } = show([], [p], 'spoken');
    expect(failed.has(p.key)).toBe(true);
    expect(shown.map((m) => m.id)).toEqual([p.key, HELD_ID]);
  });
});

describe('useChatLines', () => {
  const card = (version: number) => ({ id: 'r', version, title: 't' }) as unknown as ResultCard;
  const open = (shown: AgentMessage[], visible = new Set(['me', 'other'])) =>
    renderHook(
      (p: { shown: AgentMessage[] }) =>
        useChatLines({ agent, shown: p.shown, visible, jumpTo: null, onOpenAgent: () => {} }),
      { initialProps: { shown } }
    );
  const asked = said('ask', {
    kind: 'approval',
    approval: { status: 'pending', prompt: { owner: { id: 'other' } } },
  } as unknown as Partial<AgentMessage>);

  it('leaves another agent’s request to its own chip, unless that agent is hidden', () => {
    expect(open([said('a'), asked]).result.current.owned.map((m) => m.id)).toEqual(['a']);
    const alone = open([said('a'), asked], new Set(['me']));
    expect(alone.result.current.owned.map((m) => m.id)).toEqual(['a', 'ask']);
  });

  it('keeps the same versions while no result changed, so its cards don’t redraw', () => {
    const first = said('a', { result: card(1) });
    const { result, rerender } = open([first]);
    const before = result.current.versionsByResult;
    rerender({ shown: [first, said('b')] });
    expect(result.current.versionsByResult).toBe(before);
    const second = said('c', { result: card(2) });
    rerender({ shown: [first, said('b'), second] });
    expect(result.current.versionsByResult.get('r')?.map((c) => c.version)).toEqual([1, 2]);
  });
});
