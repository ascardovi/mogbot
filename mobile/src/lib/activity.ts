/**
 * What a turn is doing, in one place: the row above the composer while an
 * agent works ("Running npm test · 8 steps · 3m 1s ›") and the sheet it
 * opens (`app/activity.tsx`), which "Worked 6 min · 14 steps" under a reply
 * opens too. The words here are the desk's (`AgentWorkingIndicator.tsx`,
 * `AgentActivity.tsx`), so both say the same thing. Pure, so it's tested.
 */

import {
  formatDuration,
  indicatorWords,
  quietLine,
  type Agent,
  type AgentMessage,
  type TurnWork,
  type WorkStep,
} from '@shipstudio/companion-protocol';
import { createContext, useContext } from 'react';
import type { Item } from './timeline';
import { liveCallShown, workSummary } from './work';

/** The store key of the chat a row or a "Worked" line is drawn in (a conversation, a room). */
export const ActivityChatContext = createContext<string | null>(null);
export const useActivityChat = () => useContext(ActivityChatContext);

/** The sheet's route for a turn: whose, when it began, and the chat its lines are in. */
export function activityRoute(agentId: string, startedAt: number, chat?: string | null) {
  return {
    pathname: '/activity' as const,
    params: { agentId, startedAt: String(startedAt), ...(chat ? { chat } : {}) },
  };
}

/** The turn an agent is in now, while it isn't idle. */
export const runningWork = (agent: Agent | null | undefined): TurnWork | undefined =>
  agent && agent.status.state !== 'idle' ? agent.status.work : undefined;

/** The teammate a `message_agent` call is waiting on, when its own turn is running. */
export function helperFor(work: TurnWork | undefined, agents: readonly Agent[]): Agent | undefined {
  const id = work?.current?.agentId;
  const helper = id ? agents.find((a) => a.id === id) : undefined;
  return helper && runningWork(helper) ? helper : undefined;
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export interface LiveRowWords {
  /** What it's doing now: "Running npm test", "Voice: Drafting the post". */
  words: string;
  /** "3 of 8 · 8 steps · 3m 1s"; empty when quiet. */
  meta: string;
  /** No progress for a while: the key rests and the words hold still. */
  quiet: boolean;
  /** The teammate whose step this is, when the agent is waiting on one. */
  helper?: Agent;
  /** For VoiceOver: who, what, how far. */
  spoken: string;
}

/**
 * The row's words from what the Mac observed. Waiting on a teammate it
 * asked, the row says what that teammate is doing and counts its steps.
 */
export function liveRowWords(
  agent: Agent,
  label: string,
  agents: readonly Agent[],
  now: number
): LiveRowWords {
  const work = agent.status.work;
  const quiet = quietLine(work, now);
  if (quiet) {
    const call = liveCallShown(work, agent.status.activity);
    const words = `${quiet}${call ? ` · ${call.label}` : ''}`;
    return { words, meta: '', quiet: true, spoken: `${agent.name}: ${words}` };
  }
  const helper = helperFor(work, agents);
  const counted = helper?.status.work ?? work;
  const activity = (who: Agent, fallback: string | null) => {
    const call = liveCallShown(who.status.work, who.status.activity);
    return call?.label ?? fallback;
  };
  const plain = label && label !== 'Thinking' ? label : null;
  const said = helper
    ? indicatorWords(activity(helper, helper.status.activity), counted, now)
    : indicatorWords(activity(agent, plain), work, now);
  const words = helper ? `${helper.name}: ${said.phrase}` : said.phrase;
  const steps = counted && counted.stepCount > 0 ? plural(counted.stepCount, 'step') : null;
  const meta = [said.progress, steps, said.elapsed].filter(Boolean).join(' · ');
  const spoken = [`${agent.name}: ${words}`, meta].filter(Boolean).join(', ');
  return { words, meta, quiet: said.quiet, helper, spoken };
}

/** How a turn ended, from the line its steps are kept under. */
export type TurnEnd = 'finished' | 'stopped' | 'failed';

export function turnEnd(
  anchor: Pick<AgentMessage, 'kind' | 'stopped' | 'failure'> | undefined
): TurnEnd {
  if (anchor?.stopped) return 'stopped';
  if (anchor?.kind === 'error' || anchor?.failure) return 'failed';
  return 'finished';
}

const END_WORD: Record<TurnEnd, string> = {
  finished: 'Finished',
  stopped: 'Stopped',
  failed: 'Didn’t finish',
};

/** Under the sheet's title: "Working · 3m 1s", "Finished · 26s · 4 steps". */
export function activityStatus(
  work: TurnWork | undefined,
  live: boolean,
  now: number,
  end: TurnEnd = 'finished'
): string {
  if (live && work) return `Working · ${formatDuration(now - work.startedAt)}`;
  if (!work) return END_WORD[end];
  const rest = workSummary(work).replace(/^Worked /, '');
  // A turn with no steps says only how long it took, when that is known.
  const said = work.stepCount === 0 ? rest.replace(/( · )?0 steps/i, '') : rest;
  return said
    ? `${END_WORD[end]} · ${said.charAt(0).toLowerCase()}${said.slice(1)}`
    : END_WORD[end];
}

/**
 * The chat without its working line, and that line: while a turn runs it is
 * the row above the composer, not a row of the conversation. "Needs your OK
 * on …" stays in the chat (it has a card to review), and so do the wordless
 * dots mid-import, which the bar above the composer speaks for.
 */
export function liftWorking(items: Item[]): { items: Item[]; label: string | null } {
  const at = items.findIndex((i) => i.kind === 'working' && !i.needsOk && !!i.label);
  if (at < 0) return { items, label: null };
  const row = items[at] as Extract<Item, { kind: 'working' }>;
  return { items: [...items.slice(0, at), ...items.slice(at + 1)], label: row.label };
}

/** Steps shown before the rest fold into "Show N earlier steps": a long turn stays light. */
export const STEPS_SHOWN = 40;

/** The newest steps of a long list, and how many are folded above them. */
export function foldSteps<S>(steps: S[], open: boolean): { shown: S[]; folded: number } {
  if (open || steps.length <= STEPS_SHOWN) return { shown: steps, folded: 0 };
  return { shown: steps.slice(-STEPS_SHOWN), folded: steps.length - STEPS_SHOWN };
}

/**
 * The teammates a turn asked whose own turns are running now, each under
 * the newest step that asked it: where its steps are grouped.
 */
export function helperGroups(
  steps: WorkStep[],
  agents: readonly Agent[],
  /** The teammate the call in flight waits on: grouped under that row instead. */
  current?: string
): Map<number, Agent> {
  const out = new Map<number, Agent>();
  const seen = new Set<string>(current ? [current] : []);
  for (let i = steps.length - 1; i >= 0; i--) {
    const id = steps[i].agentId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const helper = agents.find((a) => a.id === id);
    if (helper && runningWork(helper)) out.set(i, helper);
  }
  return out;
}
