/**
 * Sending from an agent's chat: words, files, a retry, and an edit that goes
 * back to just before the message it replaces. What it carries (quotes, a
 * reply, "Ask for changes") is its conversation's own (`useConversationState`),
 * and a send that fails is put back there.
 *
 * @module components/agents/useSendMessage
 */

import { FIRST_CONVERSATION } from '../../lib/agentConversations';
import {
  interruptAgent,
  sendAgentMessage,
  withQuotes,
  type Agent,
  type AgentRef,
} from '../../lib/agents';
import { markSent, rewindConversation, upsertMessage } from '../../lib/agentsStore';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { useStableEvent } from '../../hooks/useStableEvent';
import { useOptionalToast } from '../../contexts/ToastContext';
import { toOutgoing } from './useComposerAttachments';
import type { useComposerAttachments } from './useComposerAttachments';
import { newPending, type ConversationState, type Pending } from './useConversationState';

interface Sending {
  agent: Agent;
  /** The conversation on screen. */
  viewing: string | undefined;
  composing: ConversationState;
  attachments: ReturnType<typeof useComposerAttachments>;
  getDraft: () => string;
  setDraft: (text: string) => void;
  dictating: boolean;
  noteSent: (typed: string) => void;
  mentionsIn: (text: string) => AgentRef[];
  /** On an edit: also undo the code changes since the message. */
  undoCode: boolean;
  /** The reader follows what they send. */
  toBottom: () => void;
}

export function useSendMessage({
  agent,
  viewing,
  composing,
  attachments,
  getDraft,
  setDraft,
  dictating,
  noteSent,
  mentionsIn,
  undoCode,
  toBottom,
}: Sending) {
  const { pending, setPending, quotes, replying, revising, editing, compose, composeHere } =
    composing;
  const { showToast } = useOptionalToast();
  const staged = attachments.items;
  const busy = agent.status.state !== 'idle';

  const interrupt = async (messageId: string, clicked = false) => {
    try {
      const accepted = await interruptAgent(agent.id, messageId);
      if (clicked) {
        showToast(
          accepted
            ? 'Stopping to read this now'
            : 'Nothing to stop. It may already be reading this.',
          'info'
        );
      }
    } catch (error) {
      showToast(formatCommandError(asCommandError(error)), 'error');
    }
  };

  /** `now`: interrupt the turn in progress once it has the message (⌘↵). */
  const deliver = async (entry: Pending, now = false) => {
    try {
      const ids = entry.mentions.map((m) => m.id);
      const message = await sendAgentMessage(
        agent.id,
        entry.text,
        entry.resend,
        ids,
        entry.revises?.id,
        entry.conversation ?? viewing,
        undefined,
        entry.replyTo?.id
      );
      setPending((list) => list.map((p) => (p.key === entry.key ? { ...p, id: message.id } : p)));
      upsertMessage(message);
      if (now) await interrupt(message.id);
    } catch (error) {
      setPending((list) => list.map((p) => (p.key === entry.key ? { ...p, failed: true } : p)));
      showToast(formatCommandError(asCommandError(error)), 'error');
    }
  };

  // Words alone appear at once and retry in place. Files have to be copied
  // into the agent's home first, so that send shows them as they were staged,
  // marked "Sending…", and a failure puts everything back in the composer.
  const sendWithFiles = async (
    typed: string,
    quoted: string[],
    files: typeof staged,
    now: boolean
  ) => {
    toBottom();
    const text = withQuotes(quoted, typed);
    const asked = revising;
    const replied = replying;
    const putBack = composeHere();
    const entry = newPending(text, mentionsIn(typed), {
      conversation: viewing,
      files,
      ...(asked ? { revises: asked } : {}),
      ...(replied ? { replyTo: replied } : {}),
    });
    setPending((list) => [...list, entry]);
    try {
      const outgoing = await toOutgoing(files);
      const ids = entry.mentions.map((m) => m.id);
      const message = await sendAgentMessage(
        agent.id,
        text,
        outgoing,
        ids,
        asked?.id,
        viewing,
        undefined,
        replied?.id
      );
      setPending((list) =>
        list.map((p) => (p.key === entry.key ? { ...p, id: message.id, files: undefined } : p))
      );
      upsertMessage(message);
      if (now) await interrupt(message.id);
    } catch (error) {
      setPending((list) => list.filter((p) => p.key !== entry.key));
      setDraft(typed);
      putBack({ quotes: quoted, revising: asked, replying: replied });
      attachments.setItems(files);
      showToast(formatCommandError(asCommandError(error)), 'error');
    }
  };

  /** Words alone (or a retry's files, already here): on screen at once, and in the row. */
  const sendText = (text: string, now = false, extra: Partial<Pending> = {}) => {
    toBottom();
    const entry = newPending(text, extra.mentions ?? mentionsIn(text), {
      conversation: viewing,
      ...extra,
    });
    setPending((list) => [...list, entry]);
    markSent(agent.id, text);
    void deliver(entry, now);
  };

  /** `now`: rather than queue behind the turn in progress, interrupt it. */
  const send = useStableEvent((asked: boolean = false) => {
    // Waiting on a card: a message is the answer. It goes now (the turn
    // waiting on the card is interrupted and the card closes as moved on),
    // rather than waiting behind a question nobody must answer.
    const now = asked || (agent.status.state === 'waiting' && !agent.takeover);
    const draft = getDraft();
    const canSend = draft.trim().length > 0 || staged.length > 0 || quotes.length > 0;
    if (!canSend || dictating) return;
    const typed = draft.trim();
    noteSent(typed);
    // Edit and resend: back to just before the message, then this goes there.
    if (editing) {
      const target = editing;
      const files = staged;
      const quoted = quotes;
      const replied = replying ?? target.replyTo ?? null;
      const putBack = composeHere();
      compose({ editing: null, replying: null, quotes: [] });
      setDraft('');
      if (files.length) attachments.setItems([]);
      void rewindConversation(agent.id, viewing ?? FIRST_CONVERSATION, target.id, undoCode).then(
        () => {
          if (files.length) void sendWithFiles(typed, quoted, files, false);
          else sendText(withQuotes(quoted, typed), false, replied ? { replyTo: replied } : {});
        },
        (error: unknown) => {
          putBack({ editing: target, replying: replied, quotes: quoted });
          setDraft(typed);
          if (files.length) attachments.setItems(files);
          showToast(formatCommandError(asCommandError(error)), 'error');
        }
      );
      return;
    }
    setDraft('');
    compose({ quotes: [], revising: null, replying: null });
    if (staged.length > 0) {
      toBottom();
      attachments.setItems([]);
      void sendWithFiles(typed, quotes, staged, now && busy);
      return;
    }
    sendText(withQuotes(quotes, typed), now && busy, {
      ...(revising ? { revises: revising } : {}),
      ...(replying ? { replyTo: replying } : {}),
    });
  });

  // Stable, for the memoised rows.
  const retry = useStableEvent((key: string) => {
    const entry = pending.find((p) => p.key === key);
    if (!entry) return;
    setPending((list) => list.map((p) => (p.key === key ? { ...p, failed: false } : p)));
    void deliver(entry);
  });
  const interruptNow = useStableEvent((id: string) => void interrupt(id, true));

  return { sendText, send, retry, interruptNow };
}
