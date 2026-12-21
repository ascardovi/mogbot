/**
 * Going back in a chat: edit and resend, fork from here, rewind to here. From a
 * message's menu or ⌘K, with the confirm and the picker they open.
 *
 * @module components/agents/useGoBack
 */

import type { ConversationState } from './useConversationState';
import { useEffect, useMemo, useState } from 'react';
import { GO_BACK_MENU } from './AgentActions';
import { FIRST_CONVERSATION } from '../../lib/agentConversations';
import {
  GO_BACK_ICONS,
  GO_BACK_ORDER,
  GoBackConfirm,
  GO_BACK_PICK_MAX,
  GoBackPicker,
  useUndoCode,
  type GoBackAction,
} from './AgentGoBack';
import { GO_BACK_LABELS, goBackBlocked } from '../../../packages/companion-protocol/src/rewind';
import { useCommands } from '../../commands/useCommands';
import { useStableEvent } from '../../hooks/useStableEvent';
import { type Agent, type AgentMessage } from '../../lib/agents';
import { forkConversation, rewindConversation } from '../../lib/agentsStore';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { useOptionalToast } from '../../contexts/ToastContext';

export function useGoBack({
  agent,
  viewing,
  busy,
  driven,
  shown,
  localIds,
  rewound,
  composing,
  typeWords,
  page,
}: {
  agent: Agent;
  viewing: string | undefined;
  busy: boolean;
  driven: boolean;
  shown: AgentMessage[];
  /** Sends still on their way: nothing to go back to yet. */
  localIds: ReadonlySet<string>;
  /** Lines a rewind already passed over. */
  rewound: ReadonlyMap<string, string>;
  composing: ConversationState;
  /** Put words in the composer, for an edit. */
  typeWords: (text: string) => void;
  /** The conversation's living page, which a rewind leaves as it is. */
  page: string | undefined;
}) {
  const { editing, goBackAsk, compose } = composing;
  const { showToast } = useOptionalToast();
  // Edit and resend, Fork from here, Rewind to here (`AgentGoBack`).
  const goBack = useMemo(
    () => ({ agentName: agent.name, working: busy, driven }),
    [agent.name, busy, driven]
  );
  const [goingBack, setGoingBack] = useState(false);
  // "Also undo the code changes since then" (`rewind_code`): asked of the
  // Mac for the message being rewound to or edited, off until picked.
  const where = viewing ?? FIRST_CONVERSATION;
  const rewindCode = useUndoCode(
    agent.id,
    where,
    goBackAsk?.action === 'rewind' ? goBackAsk.messageId : null
  );
  const editCode = useUndoCode(agent.id, where, editing?.id ?? null);
  const onGoBack = useStableEvent((action: GoBackAction, message: AgentMessage) => {
    if (action === 'edit') {
      // The reply it answered goes again with the edit (the line shows it).
      compose({ editing: message, replying: message.replyTo ?? null });
      typeWords(message.text);
      return;
    }
    compose({ goBackAsk: { action, messageId: message.id, text: message.text } });
  });
  const confirmGoBack = async () => {
    if (!goBackAsk) return;
    setGoingBack(true);
    try {
      if (goBackAsk.action === 'fork') await forkConversation(agent.id, where, goBackAsk.messageId);
      else await rewindConversation(agent.id, where, goBackAsk.messageId, rewindCode.undo);
      compose({ goBackAsk: null });
    } catch (error) {
      showToast(formatCommandError(asCommandError(error)), 'error');
    } finally {
      setGoingBack(false);
    }
  };
  // Your messages that can be gone back to, newest first: ⌘K's picker.
  const ownRecent = useMemo(() => {
    const out: AgentMessage[] = [];
    for (let i = shown.length - 1; i >= 0 && out.length < GO_BACK_PICK_MAX; i--) {
      const m = shown[i];
      if (m.kind === 'user' && !localIds.has(m.id) && !rewound.has(m.id)) out.push(m);
    }
    return out;
  }, [shown, localIds, rewound]);
  const lastOwn = ownRecent[0] ?? null;
  const [picking, setPicking] = useState(false);
  useEffect(() => setPicking(false), [viewing]);
  const pickGoBack = (action: GoBackAction, id: string) => {
    const m = ownRecent.find((x) => x.id === id);
    setPicking(false);
    if (m) onGoBack(action, m);
  };
  useCommands(
    () =>
      ownRecent.length > 0
        ? [
            {
              id: 'agents.goBack.pick',
              title: GO_BACK_MENU,
              subtitle: `Edit, fork or rewind, in your chat with ${agent.name}`,
              icon: GO_BACK_ICONS.rewind,
              category: 'action' as const,
              keywords: [
                'rewind',
                'fork',
                'edit',
                'resend',
                'undo',
                'branch',
                'go back',
                'earlier',
              ],
              run: () => setPicking(true),
            },
          ]
        : [],
    [ownRecent.length, agent.name]
  );
  useCommands(
    () =>
      lastOwn
        ? GO_BACK_ORDER.map((action) => ({
            id: `agents.goBack.${action}`,
            title: `${GO_BACK_LABELS[action]}: your last message to ${agent.name}`,
            icon: GO_BACK_ICONS[action],
            category: 'action' as const,
            keywords: ['rewind', 'fork', 'edit', 'resend', 'undo', 'branch', 'go back', 'retry'],
            when: () => goBackBlocked(action, goBack) === null,
            run: () => onGoBack(action, lastOwn),
          }))
        : [],
    [lastOwn, agent.name, goBack, onGoBack]
  );

  const dialogs = (
    <>
      <GoBackPicker
        open={picking}
        messages={ownRecent}
        state={goBack}
        onPick={pickGoBack}
        onClose={() => setPicking(false)}
      />
      <GoBackConfirm
        ask={goBackAsk}
        agentName={agent.name}
        project={agent.project ? agent.project.split('/').filter(Boolean).pop() : null}
        page={page}
        code={rewindCode}
        busy={goingBack}
        onCancel={() => compose({ goBackAsk: null })}
        onConfirm={() => void confirmGoBack()}
      />
    </>
  );
  return { goBack, onGoBack, editCode, dialogs };
}
