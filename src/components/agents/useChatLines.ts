/**
 * Which lines the chat shows: the ones on disk with yours still on their way
 * (`useShownLines`), then without what belongs elsewhere (another agent's
 * request, remarks on the way through a turn, what was said in a room), and
 * the versions of each result (`useChatLines`).
 *
 * @module components/agents/useChatLines
 */

import { useMemo, useState } from 'react';
import { HELD_ID } from './AgentChatRows';
import type { Pending } from './useConversationState';
import type { DraftAttachment } from './useComposerAttachments';
import {
  buildChatItems,
  foldResultReplies,
  newestResults,
  resultVersions,
  type Agent,
  type AgentMessage,
  type ResultCard,
} from '../../lib/agents';
import { useAgentsSelector } from '../../lib/agentsStore';
import { lastStepAt } from '../../../packages/companion-protocol/src/chatter';
import { turnSideLines } from '../../../packages/companion-protocol/src/turnLines';

/** The lines on disk, then yours on their way and the one dictation still tidies. */
export function useShownLines(
  agent: Agent,
  messages: AgentMessage[] | undefined,
  sent: Pending[],
  held: string | null
) {
  // A pending bubble gives way as soon as its message is in the store, which
  // can be before the send call returns (the backend's event can win). The
  // persisted message then renders under the pending bubble's key.
  return useMemo(() => {
    const list = foldResultReplies(messages ?? []);
    const aliases = new Map<string, string>();
    const local: AgentMessage[] = [];
    const failed = new Set<string>();
    const sending = new Map<string, DraftAttachment[]>();
    for (const p of sent) {
      const match =
        list.find((m) => m.id === p.id) ??
        list.find(
          (m) => m.kind === 'user' && m.text === p.text && m.ts >= p.ts - 5000 && !aliases.has(m.id)
        );
      if (match) {
        aliases.set(match.id, p.key);
        continue;
      }
      local.push({
        id: p.key,
        agentId: agent.id,
        ts: p.ts,
        kind: 'user',
        text: p.text,
        mentions: p.mentions,
        ...(p.revises ? { revises: p.revises } : {}),
        ...(p.replyTo ? { replyTo: p.replyTo } : {}),
      });
      if (p.failed) failed.add(p.key);
      else if (p.files) sending.set(p.key, p.files);
    }
    // Sent while dictation still tidies it: here at once, dimmed, until it goes.
    if (held !== null)
      // eslint-disable-next-line react-hooks/purity -- a stand-in for the moment before it goes
      local.push({ id: HELD_ID, agentId: agent.id, ts: Date.now(), kind: 'user', text: held });
    return { shown: [...list, ...local], aliases, failed, sending };
  }, [messages, sent, agent.id, held]);
}

type Versions = Map<string, ResultCard[]>;
const sameVersions = (a: Versions, b: Versions) =>
  a === b ||
  (a.size === b.size &&
    [...b].every(([id, cards]) => {
      const was = a.get(id);
      return was?.length === cards.length && cards.every((c, i) => c === was[i]);
    }));

export function useChatLines({
  agent,
  shown,
  visible,
  jumpTo,
  onOpenAgent,
}: {
  agent: Agent;
  shown: AgentMessage[];
  /** The ids of the agents that aren't hidden. */
  visible: ReadonlySet<string>;
  jumpTo: string | null | undefined;
  onOpenAgent: (agentId: string) => void;
}) {
  // Another agent's request (a question its project session is waiting on)
  // is offered here one way only: the "Review <name>'s request" chip at the
  // foot, which opens the same card in place. Not also as a full card inline.
  // Keyed by the owners themselves: the same owners must not rebuild the history.
  const foreignKey = useMemo(() => {
    const owners = new Set<string>();
    for (const m of shown) {
      const owner = m.approval?.prompt?.owner.id;
      if (!owner || owner === agent.id) continue;
      if (visible.has(owner)) owners.add(owner);
    }
    return [...owners].sort().join(' ');
  }, [shown, agent.id, visible]);
  const foreignOwners = useMemo(
    () => new Set(foreignKey ? foreignKey.split(' ') : []),
    [foreignKey]
  );
  const owned = useMemo(
    () =>
      foreignOwners.size === 0
        ? shown
        : shown.filter((m) => !foreignOwners.has(m.approval?.prompt?.owner.id ?? '')),
    [shown, foreignOwners]
  );
  // What it said on the way through a turn goes in the turn's steps, not the
  // chat: the chat keeps the answer (`turnChatter`; a display grouping only).
  // Read from the running turn only its start and its newest step, so a
  // status tick (every second) doesn't rebuild the history.
  const runningWork = agent.status.state === 'idle' ? null : agent.status.work;
  const runStart = runningWork?.startedAt ?? null;
  const runLast = runningWork ? lastStepAt(runningWork) : null;
  // Remarks on the way and what it sent teammates mid-turn, by the rule the
  // phone uses too (`turnSideLines`).
  const side = useMemo(
    () =>
      turnSideLines(
        owned,
        runStart === null
          ? null
          : {
              startedAt: runStart,
              stepCount: 0,
              steps: [],
              fileCount: 0,
              lastStepAt: runLast ?? undefined,
            },
        jumpTo
      ),
    [owned, runStart, runLast, jumpTo]
  );
  const hiddenKey = [...side.hidden].join(' ');
  const listed = useMemo(() => {
    if (!hiddenKey) return owned;
    const hidden = new Set(hiddenKey.split(' '));
    return owned.filter((m) => !hidden.has(m.id));
  }, [owned, hiddenKey]);
  const chatterLines = useMemo(
    () => ({ byAnchor: side.byAnchor, live: side.live, openAgent: onOpenAgent }),
    [side, onOpenAgent]
  );
  // The agent's open copy of its project: only its newest card offers Keep /
  // Discard, and that card reads the live status (it waits while working).
  const copyId = agent.copy?.id;
  const liveCopyCard = useMemo(() => {
    if (!copyId) return null;
    for (let i = shown.length - 1; i >= 0; i--) {
      const m = shown[i];
      if (m.kind === 'changes' && m.changes?.copy?.id === copyId) return m.id;
    }
    return null;
  }, [shown, copyId]);
  // Said in a room, a line folds to "Replied in <room>", except the card for
  // its open copy (Keep / Discard stays here too) and lines from a room that
  // is gone, which have nowhere else to be read.
  const roomsLoaded = useAgentsSelector((s) => s.roomsLoaded);
  const roomIds = useAgentsSelector((s) => s.rooms.map((r) => r.id).join(' '));
  const items = useMemo(() => {
    const rooms = new Set(roomIds ? roomIds.split(' ') : []);
    return buildChatItems(listed, {
      unfolded: liveCopyCard,
      folds: (roomId) => !roomsLoaded || rooms.has(roomId),
    });
  }, [listed, liveCopyCard, roomsLoaded, roomIds]);
  // Each result's newest version is drawn in full; older ones fold.
  const newestResult = useMemo(() => new Set(newestResults(shown).values()), [shown]);
  // Every version of each result, for a card's version switcher (v1 · v2).
  // Kept as the same Map while no result changed: `shown` is a new array for
  // every streamed draft (40 ms), and a new Map here re-rendered every result
  // card in the history through the context below (100 renders in a 3.5 KB
  // reply at 2,000 lines).
  const versions = useMemo(() => resultVersions(shown), [shown]);
  const [kept, setKept] = useState(versions);
  const unchanged = sameVersions(kept, versions);
  if (!unchanged) setKept(versions);
  const versionsByResult = unchanged ? kept : versions;
  return { owned, listed, items, chatterLines, liveCopyCard, newestResult, versionsByResult };
}
