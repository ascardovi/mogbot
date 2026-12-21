/**
 * What an empty chat offers to start from: the Chief's workflows, a
 * ready-made agent's own starters, or two questions for any other agent.
 *
 * @module components/agents/AgentChatStarters
 */

import { ROUTINES_NEED_THE_COMPUTER, type Agent } from '../../lib/agents';
import { needsLine, type RoleTemplate, type TemplateStarter } from '../../lib/agentTemplates';
import { CHIEF_CHIPS, ideaRepeats, type ChiefIdea } from '../../lib/chiefIdeas';
import { Button } from '../primitives/Button';
import { TextButton } from '../primitives/TextButton';
import { AgentLine } from './AgentCard';
import { KeepAwakeLink } from './AgentsStayOn';

/**
 * The Chief's first open: three workflows that run without the user
 * (overnight fixes, a team with a standup, briefs that start projects;
 * `lib/chiefIdeas.ts`), and "More ideas…" for the rest. Each types a whole
 * brief into the composer for the user to finish; nothing is sent until they
 * press Send. What one needs (GitHub, a folder) the Chief sets up first.
 * Importing is asked once, by the card above (`ImportChoiceCard`).
 */
export function ChiefStarters({
  onIdea,
  onMore,
  picked,
}: {
  onIdea: (idea: ChiefIdea) => void;
  onMore?: () => void;
  /** The idea last typed in: one that sets up a routine says where routines run. */
  picked?: ChiefIdea | null;
}) {
  return (
    <div className="agent-chat__starters">
      {CHIEF_CHIPS.map((idea) => (
        <Button
          key={idea.id}
          tabIndex={0}
          variant="secondary"
          data-idea={idea.id}
          onClick={() => onIdea(idea)}
        >
          {idea.label}
        </Button>
      ))}
      {onMore && (
        <Button tabIndex={0} variant="ghost" data-idea="more" onClick={onMore}>
          More ideas…
        </Button>
      )}
      {picked && ideaRepeats(picked) && (
        <p className="agent-chat__starters-note">
          {ROUTINES_NEED_THE_COMPUTER}
          <KeepAwakeLink />
        </p>
      )}
    </div>
  );
}
/** Any other agent's first open: what to ask a new teammate. */
const AGENT_STARTERS = ['What’s on your plate?', 'Check in with me tomorrow at 9'];

/**
 * A ready-made agent's first open: its own starters, and, for one that can't
 * work alone, the one line saying what it needs with the way to connect it.
 */
export function TemplateStarters({
  template,
  engine,
  onStarter,
  onOpenApps,
}: {
  template: RoleTemplate;
  engine: Agent['engine'];
  onStarter: (starter: TemplateStarter) => void;
  onOpenApps?: () => void;
}) {
  const needs = needsLine(template, engine);
  return (
    <>
      {needs && (
        <AgentLine className="agent-chat__needs">
          {needs}
          {engine === 'claude' && onOpenApps && (
            <>
              {' '}
              <TextButton tabIndex={0} onClick={onOpenApps}>
                Connect an app…
              </TextButton>
            </>
          )}
        </AgentLine>
      )}
      <div className="agent-chat__starters agent-chat__starters--centred">
        {template.starters.map((starter) => (
          <Button
            key={starter.label}
            tabIndex={0}
            variant="secondary"
            onClick={() => onStarter(starter)}
          >
            {starter.label}
          </Button>
        ))}
      </div>
    </>
  );
}

/** Two questions any new teammate can be asked. */
export function PlainStarters({ onSend }: { onSend: (text: string) => void }) {
  return (
    <div className="agent-chat__starters">
      {AGENT_STARTERS.map((text) => (
        <Button key={text} tabIndex={0} variant="secondary" onClick={() => onSend(text)}>
          {text}
        </Button>
      ))}
    </div>
  );
}
