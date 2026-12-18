/**
 * Words for a turn's timeline (`agents::work` in Rust): the folded line
 * under a reply ("Worked 6 min · 23 steps · edited 2 files") and the times
 * beside each step. Only what the backend observed: a part with nothing
 * behind it (no files edited, no steps) is left out, never shown as zero.
 *
 * @module lib/agentWork
 */

import { isConnectorLine, type AgentMessage, type TurnWork, type WorkStep } from './agents';

/** "40s", "6 min", "1 h 20 min". Under a second rounds up: it did take time. */
export function formatWorked(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The parts of the folded line after the time, in order. */
function countParts(work: TurnWork): string[] {
  const parts = [plural(work.stepCount, 'step')];
  if (work.fileCount > 0) parts.push(`edited ${plural(work.fileCount, 'file')}`);
  return parts;
}

/**
 * The folded line under a finished turn's last message. A turn whose end
 * wasn't recorded says nothing about its length rather than guessing one.
 */
export function workSummary(work: TurnWork): string {
  const parts = countParts(work);
  if (work.endedAt != null && work.endedAt >= work.startedAt) {
    parts.unshift(`Worked ${formatWorked(work.endedAt - work.startedAt)}`);
  } else {
    parts[0] = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  }
  return parts.join(' · ');
}

/** Beside the working line while it runs: "5 steps · edited 1 file". */
export function liveSummary(work: TurnWork): string {
  return countParts(work).join(' · ');
}

/** How far into the turn a step came: "0:12", "14:05", "1:02:03". */
export function stepOffset(step: WorkStep, startedAt: number): string {
  const total = Math.max(0, Math.floor((step.at - startedAt) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * The steps to list above the working line. The newest is left out only
 * when the working line is saying it — its call is still running and the
 * line shows that call's words — so it's never shown twice, and never
 * hidden when the line is blank or says something else (after an approval,
 * "Waiting for your OK", "Reconnecting").
 */
export function liveSteps(work: TurnWork, activity: string | null | undefined): WorkStep[] {
  const shownByLine = work.doing != null && activity != null && activity === work.doing;
  return shownByLine ? work.steps.slice(0, -1) : work.steps;
}

/** Steps seen but no longer kept (the backend keeps the newest). */
export function earlierSteps(work: TurnWork): number {
  return Math.max(0, work.stepCount - work.steps.length);
}

/**
 * A line this agent sent a teammate mid-turn ("Messaged Voice"): bookkeeping
 * for that turn, shown among its steps (the activity panel) rather than as a
 * chat line. Only what it sent: a message *from* a teammate is what a turn
 * answers, and stays in the chat, as does anything with a card on it and an
 * import conversation's lines. Nothing here is the only sign of work waiting
 * on the user: that is the sidebar's badge and the "needs you" bar.
 */
const sentInTurn = (m: AgentMessage) =>
  m.kind === 'sent_to_agent' && !isConnectorLine(m) && !m.approval && !m.result && !m.room;

export interface TurnPeerLines {
  hidden: Set<string>;
  /** A finished turn's sent lines, by the line its "Worked …" is under. */
  byAnchor: Map<string, AgentMessage[]>;
  /** The running turn's. */
  live: AgentMessage[];
}

/**
 * Sorts out the lines an agent sent teammates during a turn that has steps
 * (`lines` oldest first; `runningFrom` is when the turn in flight began).
 * `keep` is never moved (a line the chat was asked to jump to).
 */
export function turnPeerLines(
  lines: AgentMessage[],
  runningFrom: number | null,
  keep?: string | null
): TurnPeerLines {
  const out: TurnPeerLines = { hidden: new Set(), byAnchor: new Map(), live: [] };
  const take = (line: AgentMessage, into: AgentMessage[]) => {
    if (line.id === keep || out.hidden.has(line.id) || !sentInTurn(line)) return;
    out.hidden.add(line.id);
    into.push(line);
  };
  lines.forEach((anchor, i) => {
    const work = anchor.work;
    if (!work || work.endedAt == null || work.stepCount === 0) return;
    const moved: AgentMessage[] = [];
    for (let j = 0; j < i; j++) {
      const line = lines[j];
      if (line.ts >= work.startedAt && line.ts <= work.endedAt) take(line, moved);
    }
    if (moved.length > 0) out.byAnchor.set(anchor.id, moved);
  });
  if (runningFrom !== null) {
    for (const line of lines) if (line.ts >= runningFrom) take(line, out.live);
  }
  return out;
}
