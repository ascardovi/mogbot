/**
 * The desk's Catch up (`components/agents/AgentsCatchUp.tsx`): what waits on
 * you, one decision at a time, in the order to go through it. Pure so the
 * rules are tested: first the card each agent is blocked on right now
 * (newest first), then every other request still open, newest first, then a
 * turn that didn't finish; "Later" sends one to the back and
 * it comes back the next time you catch up (nothing is stored: what waits is
 * read again from the agents). The phone's Catch up is `mobile/src/lib/catchUp.ts`.
 *
 * @module lib/catchUpDesk
 */

import type { Agent, AgentMessage } from './agents';
import {
  CATCH_UP_ENTRY,
  catchUpDoneFrom,
  catchUpFromAgent,
  catchUpFromAgents,
  catchUpLeft,
  catchUpNeedYou,
} from '../../packages/companion-protocol/src/catchUpWords';

export interface CatchItem {
  key: string;
  agent: Agent;
  /** The request's card; absent for a turn that didn't finish. */
  message?: AgentMessage;
  /** For a turn that didn't finish: what it said when it stopped. */
  failure?: AgentMessage;
  ts: number;
}

export interface CatchGroup {
  agent: Agent;
  approvals: AgentMessage[];
  failure: AgentMessage | null;
}

/** A card this desk answers in place with Allow / Deny (the rest opens its chat). */
export function answersHere(m: AgentMessage | undefined): boolean {
  const a = m?.approval;
  if (!a || a.status !== 'pending') return false;
  return !(a.login || a.secret || a.prompt || a.connector || a.stepIn || a.crossover || a.front);
}

/**
 * The cards waiting in rooms (read from each room's thread, by the agent that
 * asked) added to that agent's group, each once, oldest first. A request made
 * in a room isn't in the agent's own chat, so without this the bell said
 * "1 needs you" while Catch up said "Needs you · 0".
 */
export function withRoomCards(
  groups: CatchGroup[],
  roomCards: Map<string, AgentMessage[]>
): CatchGroup[] {
  return groups.map((g) => {
    const cards = roomCards.get(g.agent.id);
    if (!cards?.length) return g;
    const known = new Set(g.approvals.map((m) => m.id));
    const approvals = [...g.approvals, ...cards.filter((m) => !known.has(m.id))].sort(
      (a, b) => a.ts - b.ts
    );
    return { ...g, approvals };
  });
}

/**
 * Every item: the card each waiting agent is blocked on right now (its
 * newest open one), newest first; then every other open card, newest first;
 * then turns that didn't finish. A fresh card someone is waiting on never
 * sits under a pile of days-old ones (17 Dec 2026: "Up next · 90" with the
 * two cards blocking live jobs buried below the rest).
 */
export function catchItems(groups: CatchGroup[]): CatchItem[] {
  const now: CatchItem[] = [];
  const asks: CatchItem[] = [];
  const failed: CatchItem[] = [];
  for (const g of groups) {
    const open = g.approvals.filter((m) => m.approval?.status === 'pending');
    const blocking =
      g.agent.status?.state === 'waiting' && open.length > 0
        ? open.reduce((a, b) => (b.ts >= a.ts ? b : a))
        : null;
    for (const m of open) {
      (m === blocking ? now : asks).push({ key: m.id, agent: g.agent, message: m, ts: m.ts });
    }
    if (g.failure && open.length === 0) {
      failed.push({
        key: `failed:${g.agent.id}`,
        agent: g.agent,
        failure: g.failure,
        ts: g.failure.ts,
      });
    }
  }
  const newest = (a: CatchItem, b: CatchItem) => b.ts - a.ts;
  return [...now.sort(newest), ...asks.sort(newest), ...failed.sort(newest)];
}

/** A line cut to `max` characters, at a word where it can be. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`;
}

/**
 * What a card asks for, in a few words, so no two rows read the same: the
 * plan's first action ("Push the homepage branch +1 more"), else the card's
 * own summary up to its reason ("Run a script: git" from "Run a script: git
 * — commit the GPC change"), else its title.
 */
export function cardTitle(m: AgentMessage): string {
  const a = m.approval;
  if (!a) return '';
  const first = (s: string | undefined) =>
    (s ?? '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? '';
  if (a.plan?.actions.length) {
    const more = a.plan.actions.length - 1;
    const what = cut(first(a.plan.actions[0].summary), 64);
    return more > 0 ? `${what} +${more} more` : what;
  }
  const said = first(a.summary).replace(/^\d+[.)]\s+/, '');
  if (said && !/^[{[]/.test(said)) {
    const action = said.split(' — ')[0].trim();
    return cut(action || said, 72);
  }
  return a.title;
}

/** Its reason, when the summary gives one after the action ("— commit the GPC change"). */
export function cardReason(m: AgentMessage): string {
  const a = m.approval;
  if (!a || a.plan) return '';
  const said = (a.summary ?? '').split('\n')[0].trim();
  const at = said.indexOf(' — ');
  return at >= 0 ? said.slice(at + 3).trim() : '';
}

/**
 * Cards the app closed unanswered (expired: their turn long gone, days old,
 * or asked again since), newer than `clearedAt`: folded under one quiet line
 * in Catch up, never counted as waiting. Newest first, each once.
 */
export function expiredCards(
  lines: Record<string, AgentMessage[] | undefined>,
  clearedAt: number
): AgentMessage[] {
  const seen = new Set<string>();
  const out: AgentMessage[] = [];
  for (const list of Object.values(lines)) {
    for (const m of list ?? []) {
      if (m.approval?.status !== 'expired' || m.approval.answeredFrom !== undefined) continue;
      if (m.ts <= clearedAt || seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(m);
    }
  }
  return out.sort((a, b) => b.ts - a.ts);
}

/** `items` with what was put off at the back, in the order it was put off. */
export function withLater(items: CatchItem[], later: string[]): CatchItem[] {
  const put = new Map(later.map((k, i) => [k, i]));
  const now = items.filter((i) => !put.has(i.key));
  const back = items
    .filter((i) => put.has(i.key))
    .sort((a, b) => put.get(a.key)! - put.get(b.key)!);
  return [...now, ...back];
}

/** What is left to decide this pass: everything not put off. */
export const leftCount = (items: CatchItem[], later: string[]): number =>
  items.filter((i) => !later.includes(i.key)).length;

/** What the entry's hero card says (spec-catchup-entry, option A). */
export interface EntryCard {
  state: 'many' | 'one' | 'midRun';
  /** "7 things need you", "1 thing needs you" or "4 left". */
  title: string;
  /** "From 6 agents", "<Agent>: <what>" or "3 done · from 4 agents". */
  sub: string;
  /** Start catching up, Review it or Continue. */
  action: string;
  /** The waiting agents, each once, in queue order: their keys. */
  agents: Agent[];
  /** Whether "Or pick one" lists the items (always, now; one item is a row too). */
  list: boolean;
  /** Mid-run: how far through, 0–1. */
  progress?: number;
}

/** The hero card for what waits; null when nothing does (the "All caught up" line). */
export function entryCard(items: CatchItem[], doneCount: number): EntryCard | null {
  if (items.length === 0) return null;
  const agents = [...new Map(items.map((i) => [i.agent.id, i.agent])).values()];
  if (doneCount > 0) {
    return {
      state: 'midRun',
      title: catchUpLeft(items.length),
      sub: catchUpDoneFrom(doneCount, agents.length),
      action: CATCH_UP_ENTRY.continue,
      agents,
      list: true,
      progress: doneCount / (doneCount + items.length),
    };
  }
  if (items.length === 1) {
    return {
      state: 'one',
      title: catchUpNeedYou(1),
      sub: catchUpFromAgent(items[0].agent.name),
      action: CATCH_UP_ENTRY.review,
      agents,
      // The one item is under the card too, as it is with more.
      list: true,
    };
  }
  return {
    state: 'many',
    title: catchUpNeedYou(items.length),
    sub: catchUpFromAgents(agents.length),
    action: CATCH_UP_ENTRY.start,
    agents,
    list: true,
  };
}
