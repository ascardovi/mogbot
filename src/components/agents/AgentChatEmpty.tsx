/**
 * A chat with no history to show: still being read, nothing said yet, or its
 * engine isn't here to answer.
 *
 * @module components/agents/AgentChatEmpty
 */

import { type ReactNode } from 'react';
import { InfoIcon } from '@/components/icons';
import { Button } from '../primitives/Button';
import { TextButton } from '../primitives/TextButton';
import { AgentKey } from './AgentKey';
import { type Agent, ENGINE_LABEL } from '../../lib/agents';
import { THIS_COMPUTER } from '../../lib/computer';

/**
 * A chat whose lines are still being read: a few quiet rows where they will
 * be, a reply's width on the left and one of yours on the right. Said for a
 * screen reader; never the welcome, never a blank pane.
 */
export function ChatLoading() {
  return (
    <div className="agent-chat__loading" role="status" aria-label="Loading messages">
      {(['theirs', 'mine', 'theirs', 'theirs', 'mine'] as const).map((side, i) => (
        <span key={i} className="agent-chat__loading-row" data-side={side} />
      ))}
    </div>
  );
}

/** Nothing said yet: who this is and what to start from. */
export function EmptyChat({
  agent,
  starters,
  onEdit,
}: {
  agent: Agent;
  starters: ReactNode;
  onEdit: () => void;
}) {
  return (
    <div className="agent-chat__empty">
      <AgentKey id={agent.id} name={agent.name} color={agent.color} size="lg" />
      <p className="agent-chat__empty-name">{agent.name}</p>
      {agent.isMain ? (
        <>
          <p className="agent-chat__empty-role">
            Tell me what you’re working on and I’ll put a team together. I create agents, hand them
            the work, and bring you what comes back.
          </p>
          {starters}
        </>
      ) : (
        <>
          {agent.role && <p className="agent-chat__empty-role">{agent.role}</p>}
          <p className="agent-chat__empty-hint">
            It remembers what you tell it. Anything risky comes to you first, for you to Allow or
            Deny.
          </p>
          <TextButton tabIndex={0} onClick={onEdit}>
            View instructions
          </TextButton>
          {starters}
        </>
      )}
    </div>
  );
}

/** The message box's place while the agent's engine is signed out or missing. */
export function EngineMissing({
  agent,
  installed: engineInstalled,
  onSetUp: onSetUpEngine,
}: {
  agent: Agent;
  installed: boolean;
  onSetUp: () => void;
}) {
  return (
    <div className="agent-composer agent-composer--blocked" role="status">
      <InfoIcon size={14} className="agent-composer__blocked-icon" />
      <span className="agent-composer__blocked-text">
        {engineInstalled
          ? `${agent.name} runs on ${ENGINE_LABEL[agent.engine]}, which is signed out on ${THIS_COMPUTER}.`
          : `${agent.name} runs on ${ENGINE_LABEL[agent.engine]}, which isn’t installed on ${THIS_COMPUTER} yet.`}
      </span>
      <Button tabIndex={0} variant="primary" onClick={onSetUpEngine}>
        {engineInstalled ? 'Sign in' : `Set up ${ENGINE_LABEL[agent.engine]}`}
      </Button>
    </div>
  );
}
