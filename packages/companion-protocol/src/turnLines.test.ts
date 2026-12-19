import { describe, expect, it } from 'vitest';
import type { TurnWork, WorkStep } from './model';
import { sentInTurn, turnPeerLines, turnSideLines, withSaid, type TurnLine } from './turnLines';

const step = (at: number): WorkStep => ({ at, kind: 'read', label: `Read ${at}` });
const line = (id: string, kind: string, ts: number, more: Partial<TurnLine> = {}): TurnLine => ({
  id,
  kind,
  ts,
  text: `line ${id}`,
  ...more,
});
const voice = { id: 'voice', name: 'Voice' };
const sent = (id: string, ts: number, more: Partial<TurnLine> = {}) =>
  line(id, 'sent_to_agent', ts, { peer: voice, ...more });
const done = (steps: number[], extra: Partial<TurnWork> = {}): TurnWork => ({
  startedAt: 100,
  endedAt: 1000,
  stepCount: steps.length,
  steps: steps.map(step),
  fileCount: 0,
  ...extra,
});
const running = (steps: number[], startedAt = 2000): TurnWork => ({
  startedAt,
  stepCount: steps.length,
  steps: steps.map(step),
  fileCount: 0,
});

describe('sentInTurn', () => {
  it('is only a plain line this agent sent a teammate', () => {
    expect(sentInTurn(sent('a', 1))).toBe(true);
    expect(sentInTurn(line('a', 'from_agent', 1, { peer: voice }))).toBe(false);
    expect(sentInTurn(line('a', 'agent', 1))).toBe(false);
  });

  it('never a card, a result, a room’s line or an import conversation’s', () => {
    expect(sentInTurn(sent('a', 1, { approval: {} }))).toBe(false);
    expect(sentInTurn(sent('a', 1, { result: {} }))).toBe(false);
    expect(sentInTurn(sent('a', 1, { room: 'r1' }))).toBe(false);
    expect(sentInTurn(sent('a', 1, { peer: { id: 'connector:grok', name: 'Grok' } }))).toBe(false);
  });
});

describe('turnPeerLines', () => {
  it('moves what a finished turn sent under the line its steps are under', () => {
    const lines = [
      line('u', 'user', 100),
      sent('s1', 200),
      line('f', 'from_agent', 600, { peer: voice }),
      sent('s2', 700),
      line('r', 'agent', 1000, { work: done([150, 650]) }),
    ];
    const r = turnPeerLines(lines, null);
    expect([...r.hidden]).toEqual(['s1', 's2']);
    expect(r.byAnchor.get('r')?.map((l) => l.id)).toEqual(['s1', 's2']);
    expect(r.live).toEqual([]);
  });

  it('leaves a turn with no steps alone, and a line outside any turn', () => {
    const lines = [
      sent('before', 50),
      sent('s1', 200),
      line('r', 'agent', 1000, { work: done([]) }),
    ];
    expect(turnPeerLines(lines, null).hidden.size).toBe(0);
  });

  it('takes the running turn’s lines, and never the one the chat jumps to', () => {
    const lines = [line('u', 'user', 2000), sent('s1', 2100), sent('s2', 2200)];
    const r = turnPeerLines(lines, 2000, 's2');
    expect(r.live.map((l) => l.id)).toEqual(['s1']);
    expect([...r.hidden]).toEqual(['s1']);
  });

  it('gives a line to one turn only', () => {
    const lines = [
      sent('s1', 900),
      line('r', 'agent', 1000, { work: done([150]) }),
      sent('s2', 1000),
      line('u', 'user', 1000),
    ];
    const r = turnPeerLines(lines, 1000);
    expect(r.byAnchor.get('r')?.map((l) => l.id)).toEqual(['s1']);
    expect(r.live.map((l) => l.id)).toEqual(['s2']);
  });
});

describe('turnSideLines', () => {
  it('is remarks on the way and sent lines together, by time', () => {
    const lines = [
      line('u', 'user', 100),
      line('a', 'agent', 110, { text: 'Let me check the footer.' }),
      sent('s1', 300),
      line('b', 'agent', 500, { text: 'Now the tests.' }),
      line('q', 'agent', 600, { text: 'Which domain is right?' }),
      line('r', 'agent', 1000, { text: 'Fixed.', work: done([200, 400, 700]) }),
    ];
    const r = turnSideLines(lines);
    expect(r.byAnchor.get('r')?.map((l) => l.id)).toEqual(['a', 's1', 'b']);
    // A question stays in the chat.
    expect(r.hidden.has('q')).toBe(false);
    expect(r.hidden.has('r')).toBe(false);
  });

  it('holds the running turn’s lines until the turn ends', () => {
    const lines = [
      line('u', 'user', 2000),
      line('a', 'agent', 2010, { text: 'Starting with the footer.' }),
      sent('s1', 2050),
      line('b', 'agent', 2300, { text: 'Tests are running.' }),
    ];
    const r = turnSideLines(lines, running([2100, 2200]));
    expect(r.live.map((l) => l.id)).toEqual(['a', 's1']);
    // Written after its last step: still the newest thing it said, in the chat.
    expect(r.hidden.has('b')).toBe(false);
  });

  it('moves nothing for a turn that has ended or none at all', () => {
    const lines = [line('u', 'user', 2000), sent('s1', 2050)];
    expect(turnSideLines(lines, null).hidden.size).toBe(0);
    expect(turnSideLines(lines, { ...running([2100]), endedAt: 2500 }).hidden.size).toBe(0);
  });
});

describe('withSaid', () => {
  it('places a line before the step at its moment and keeps the step’s index', () => {
    const rows = withSaid([step(10), step(20)], [{ ts: 5 }, { ts: 20 }, { ts: 30 }]);
    expect(rows.map((r) => ('line' in r ? `said@${r.line.ts}` : `step${r.index}`))).toEqual([
      'said@5',
      'step0',
      'said@20',
      'step1',
      'said@30',
    ]);
  });
});
