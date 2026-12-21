/**
 * Answering a line from the line itself: a reply to a message, and the answer
 * to a question an agent drew as a block. Both kept stable, so a new message
 * doesn't redraw the history.
 *
 * @module components/agents/useChatReplies
 */

import { useMemo, useRef, type RefObject } from 'react';
import type { ReplyApi } from './ReplyContext';
import type { BlockReply } from './blocks/blockReply';
import type { ConversationState } from './useConversationState';
import { useStableEvent } from '../../hooks/useStableEvent';
import { replyTargetOf } from '../../lib/replyTo';
import { scrollMotion } from '../../lib/motion';
import type { Agent, AgentMessage } from '../../lib/agents';
import { answerAfter } from '../../../packages/companion-protocol/src/blocks';
import { newestSaid } from '../../../packages/companion-protocol/src/proseChoices';

export function useChatReplies({
  agent,
  shown,
  compose,
  inputRef,
  messagesRef,
  sendStarter,
  typeStarter,
}: {
  agent: Agent;
  shown: AgentMessage[];
  compose: ConversationState['compose'];
  inputRef: RefObject<HTMLTextAreaElement | null>;
  messagesRef: RefObject<HTMLDivElement | null>;
  /** Sent as your message. */
  sendStarter: (text: string) => void;
  /** Typed into the composer, for you to finish. */
  typeStarter: (text: string) => void;
}) {
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const replyApi = useMemo<ReplyApi>(
    () => ({
      reply: (m) => {
        compose({ replying: replyTargetOf(m, agent.name) });
        requestAnimationFrame(() => inputRef.current?.focus());
      },
      cancel: () => compose({ replying: null }),
      has: (id) => shownRef.current.some((m) => m.id === id),
      jump: (id) => {
        const row = messagesRef.current?.querySelector<HTMLElement>(
          `[data-message-ids~="${CSS.escape(id)}"]`
        );
        if (!row) return false;
        row.scrollIntoView({ block: 'center', behavior: scrollMotion() });
        row.setAttribute('data-flash', '');
        window.setTimeout(() => row.removeAttribute('data-flash'), 700);
        return true;
      },
    }),
    // inputRef and messagesRef are stable refs.
    [agent.name, compose, inputRef, messagesRef]
  );
  /**
   * How a block's answer goes back (`blocks/blockReply.tsx`): sent as your
   * message, or typed into the composer when the blocks came from a turn
   * reading outside text. Kept stable, so a new message doesn't redraw
   * every chart.
   */
  const replySend = useStableEvent((text: string) => sendStarter(text));
  const replyStage = useStableEvent((text: string) => typeStarter(text));
  const blockReply = useMemo<BlockReply>(
    () => ({
      send: replySend,
      stage: replyStage,
      answerOf: (id) => answerAfter(shownRef.current, id),
      newest: () => newestSaid(shownRef.current),
    }),
    // A message arriving can answer a block: re-read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replySend, replyStage, shown.length]
  );
  return { replyApi, blockReply };
}
