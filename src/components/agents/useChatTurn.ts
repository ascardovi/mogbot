/**
 * The running turn as the chat's lines read it: its state and start, which of
 * your messages it already took, and which still wait for the next one.
 *
 * @module components/agents/useChatTurn
 */

import { useMemo } from 'react';
import {
  drivingBriefId,
  isQueued,
  type Agent,
  type AgentMessage,
  type AgentTurn,
  type ChatItem,
} from '../../lib/agents';

export function useChatTurn({
  agent,
  items,
  shown,
  failed,
}: {
  agent: Agent;
  items: ChatItem[];
  shown: AgentMessage[];
  /** Your messages that didn't go. */
  failed: ReadonlySet<string>;
}) {
  // These read only the turn's state and start, and a take-over's: not the
  // activity line that changes with every step.
  const turnState = agent.status.state;
  const turnSince = agent.status.since;
  const takeoverSince = agent.takeover?.since;
  // Your messages the turn took mid-turn: joined, so a new status with the
  // same ids doesn't rebuild everything that reads the turn.
  const handedKey = agent.status.work?.handed?.join('\n') ?? '';
  const heardKey = agent.status.work?.heard?.join('\n') ?? '';
  const turn = useMemo(
    () =>
      ({
        status: { state: turnState, since: turnSince },
        takeover: takeoverSince === undefined ? undefined : { since: takeoverSince },
        handed: handedKey ? handedKey.split('\n') : undefined,
        heard: heardKey ? heardKey.split('\n') : undefined,
      }) satisfies AgentTurn,
    [turnState, turnSince, takeoverSince, handedKey, heardKey]
  );
  const drivingId = useMemo(() => drivingBriefId(items, turn), [items, turn]);
  // Mid-turn, what you send waits for the next turn. The newest waiting
  // message says so and offers to interrupt instead.
  const queuedId = useMemo(() => {
    const waiting = shown.filter((m) => !failed.has(m.id) && isQueued(m, turn));
    return waiting[waiting.length - 1]?.id ?? null;
  }, [shown, failed, turn]);
  // What it's doing now goes above what's waiting: the indicator sits before
  // the run of queued messages at the end, not under them.
  const queuedFrom = useMemo(() => {
    let from = items.length;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type === 'day') continue;
      if (item.type !== 'message' || !isQueued(item.message, turn)) break;
      from = i;
    }
    // Leave a day divider that opens the run above the indicator, with its day.
    while (from < items.length && items[from].type === 'day') from++;
    return from;
  }, [items, turn]);
  return { turn, drivingId, queuedId, queuedFrom };
}
