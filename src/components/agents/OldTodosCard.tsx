/**
 * One collapsed card in an agent's chat: its open lines from the old task
 * list (`lib/oldTodos`). Keep in memory puts one line naming them in its
 * memory; Clear just puts the card away. Either way the old file is kept,
 * renamed, and nothing restarts on its own.
 *
 * @module components/agents/OldTodosCard
 */

import { useEffect, useState } from 'react';
import { ListIcon } from '@/components/icons';
import { Button } from '../primitives/Button';
import { TextButton } from '../primitives/TextButton';
import { AgentCard } from './AgentCard';
import { useAsyncState } from '../../hooks/useAsyncState';
import { useOptionalToast } from '../../contexts/ToastContext';
import { asCommandError, formatCommandError } from '../../lib/errors';
import {
  answerOldTodos,
  getOldTodos,
  OLD_TODOS_WORDS,
  oldTodosTitle,
  type OldTodos,
} from '../../lib/oldTodos';

export function OldTodosCard({ agentId }: { agentId: string }) {
  const { data, execute } = useAsyncState<OldTodos | null, [string]>(getOldTodos);
  const { showToast } = useOptionalToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);

  // Keyed by agent where it is drawn, so its state starts fresh per agent.
  useEffect(() => {
    execute(agentId).catch(() => undefined);
  }, [agentId, execute]);

  if (gone || !data || data.count === 0) return null;

  const answer = (keep: boolean) => {
    setBusy(true);
    answerOldTodos(agentId, keep)
      .then(() => setGone(true))
      .catch((e: unknown) => showToast(formatCommandError(asCommandError(e)), 'error'))
      .finally(() => setBusy(false));
  };

  return (
    <AgentCard
      className="agent-old-todos"
      data-testid="old-todos"
      icon={<ListIcon size={14} />}
      title={oldTodosTitle(data.count)}
      actions={
        <>
          <Button variant="secondary" size="compact" disabled={busy} onClick={() => answer(false)}>
            {OLD_TODOS_WORDS.clear}
          </Button>
          <Button variant="strong" size="compact" disabled={busy} onClick={() => answer(true)}>
            {OLD_TODOS_WORDS.keep}
          </Button>
        </>
      }
    >
      <p className="agent-old-todos__line">
        {OLD_TODOS_WORDS.body}{' '}
        <TextButton onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? OLD_TODOS_WORDS.hide : OLD_TODOS_WORDS.show}
        </TextButton>
      </p>
      {open && (
        <ul className="agent-old-todos__list">
          {data.titles.map((t, i) => (
            <li key={`${i}-${t}`}>{t}</li>
          ))}
        </ul>
      )}
    </AgentCard>
  );
}
