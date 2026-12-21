import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AgentMessage, ResultRef } from '../../lib/agents';
import { useConversationState } from './useConversationState';

const result = { id: 'res1' } as ResultRef;
const message = { id: 'm1' } as AgentMessage;

const open = (viewing: string | undefined, handed: ResultRef | null = null) =>
  renderHook(
    (p: { viewing: string | undefined }) => useConversationState(p.viewing, () => handed),
    {
      initialProps: { viewing },
    }
  );

describe('useConversationState', () => {
  it('keeps quotes with their conversation', () => {
    const { result: r, rerender } = open('one');
    act(() => r.current.compose((now) => ({ quotes: [...now.quotes, 'a'] })));
    act(() => r.current.compose((now) => ({ quotes: [...now.quotes, 'b'] })));
    rerender({ viewing: 'two' });
    expect(r.current.quotes).toEqual([]);
    rerender({ viewing: 'one' });
    expect(r.current.quotes).toEqual(['a', 'b']);
  });

  it('puts a failed send back where it was sent from', () => {
    const { result: r, rerender } = open('one');
    const putBack = r.current.composeHere();
    rerender({ viewing: 'two' });
    act(() => putBack({ quotes: ['a'], revising: result }));
    expect(r.current.quotes).toEqual([]);
    expect(r.current.revising).toBeNull();
    rerender({ viewing: 'one' });
    expect(r.current.quotes).toEqual(['a']);
    expect(r.current.revising).toBe(result);
  });

  it('drops an edit and a go-back confirm on leaving', () => {
    const { result: r, rerender } = open('one');
    act(() =>
      r.current.compose({
        editing: message,
        goBackAsk: { action: 'rewind', messageId: 'm1', text: '' },
      })
    );
    rerender({ viewing: 'two' });
    rerender({ viewing: 'one' });
    expect(r.current.editing).toBeNull();
    expect(r.current.goBackAsk).toBeNull();
  });

  it('keeps what was handed over before the conversation was known', () => {
    const { result: r, rerender } = open(undefined, result);
    expect(r.current.revising).toBe(result);
    rerender({ viewing: 'one' });
    expect(r.current.revising).toBe(result);
    rerender({ viewing: 'two' });
    expect(r.current.revising).toBeNull();
  });
});
