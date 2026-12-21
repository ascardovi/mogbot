/**
 * Dictation into this chat's composer: what it writes into, the names it
 * should know, and the last lines it reads for context.
 *
 * @module components/agents/useChatDictation
 */

import { useCallback, useMemo, useRef } from 'react';
import { useDictation } from './useDictation';
import { useStableEvent } from '../../hooks/useStableEvent';
import { dictationContext, dictationVocabulary } from '../../lib/dictation';
import { listProjects } from '../../lib/project';
import type { Agent, AgentMessage } from '../../lib/agents';
import { getAgentsSnapshot } from '../../lib/agentsStore';

export function useChatDictation({
  agent,
  messages,
  engineReady,
  getDraft,
  setDraft,
}: {
  agent: Agent;
  messages: AgentMessage[] | undefined;
  engineReady: boolean;
  getDraft: () => string;
  setDraft: (text: string) => void;
}) {
  const micRef = useRef<HTMLButtonElement>(null);
  const getVocabulary = useCallback(
    async () =>
      dictationVocabulary(
        getAgentsSnapshot().agents.map((a) => a.name),
        (await listProjects().catch(() => [])).map((p) => p.name)
      ),
    []
  );
  // The names pass reads the last few messages here (lib/dictation).
  const getContext = useStableEvent(() =>
    dictationContext(
      (Array.isArray(messages) ? messages : [])
        .filter((m) => m.kind === 'user' || m.kind === 'agent')
        .map((m) => ({ who: m.kind === 'user' ? 'Me' : agent.name, text: m.text }))
    )
  );
  const dictation = useDictation({
    getDraft,
    setDraft,
    getVocabulary,
    getContext,
    meterRef: micRef,
    enabled: engineReady,
    holdOnSend: true,
  });
  const held = dictation.held;
  // A held message is already in the chat: the field is an ordinary empty one again.
  const composerDictation = useMemo(
    () => (held === null ? dictation : { ...dictation, phase: 'idle' as const }),
    [dictation, held]
  );
  const dictating = dictation.phase !== 'idle';
  return { dictation, composerDictation, dictating, held, micRef };
}
