/**
 * The band over a chat: who this is, which conversation, and what you can open
 * from it (routines, usage, files, the agent's menu), with their ⌘K commands.
 *
 * @module components/agents/AgentChatHeader
 */

import { takeRoutineAsk } from '../../lib/routineHandoff';
import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { ActivityIcon, RoutineIcon, PaperclipIcon, PencilIcon } from '@/components/icons';
import { CompactModeToggle } from '../workspace/ModeToggle';
import { AgentKey } from './AgentKey';
import { type AgentActions } from './AgentActions';
import { AgentSchedulePopover } from './AgentSchedulePopover';
import { AgentUsageRing } from './AgentUsageRing';
import { AgentFilesModal } from './AgentFilesModal';
import { AgentSwitcher } from './AgentSwitcher';
import { ConversationSwitcher, RenameConversation } from './ConversationSwitcher';
import { AgentHeaderPanel } from './AgentHeaderPanel';
import { useOpenReach } from './openReach';
import { ConversationPagePin } from './ConversationPage';
import { AgentMenu } from './AgentMenu';
import { useCommands } from '../../commands/useCommands';
import {
  type Agent,
  roleWithoutPath,
  agentKeyState,
  hintDot,
  setAgentPaused,
} from '../../lib/agents';
import { StatusPill } from '../primitives/StatusPill';
import { useAgentsList, useAgentsSelector } from '../../lib/agentsStore';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { useOptionalToast } from '../../contexts/ToastContext';

/** The agent switcher reads the list itself: the chat around it doesn't need it. */
function LiveAgentSwitcher(props: Omit<ComponentProps<typeof AgentSwitcher>, 'agents'>) {
  const agents = useAgentsList();
  return <AgentSwitcher agents={agents} {...props} />;
}

export function AgentChatHeader({
  agent,
  viewing,
  engineReady,
  compact,
  actions,
  onOpenAgent,
  onAllTasks,
  onRetry,
  onReview,
}: {
  agent: Agent;
  viewing: string | undefined;
  engineReady: boolean;
  /** Below the compact breakpoint the sidebar is gone; this carries navigation. */
  compact?: { onGoHome: () => void; onGoProjects: () => void };
  actions: AgentActions;
  onOpenAgent: (agentId: string) => void;
  onAllTasks: () => void;
  /** Its last turn failed: send that message again. */
  onRetry?: () => void;
  /** Bring the card waiting on you into view. */
  onReview: () => void;
}) {
  const { showToast } = useOptionalToast();
  const openReach = useOpenReach();
  const [usageOpen, setUsageOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // Opened from ⌘K's "Start work when something happens…": on the When… composer.
  const [scheduleWhen, setScheduleWhen] = useState(false);
  // Opened from the Routines page's Change: on that routine's editor.
  const [scheduleRoutine, setScheduleRoutine] = useState<string | null>(null);
  const openSchedule = useCallback((open: boolean) => {
    setScheduleOpen(open);
    if (!open) {
      setScheduleWhen(false);
      setScheduleRoutine(null);
    }
  }, []);
  useEffect(() => {
    const routine = takeRoutineAsk(agent.id);
    if (!routine) return;
    // Once, on opening: the popover needs its anchor in the page first.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setScheduleRoutine(routine);
    setScheduleOpen(true);
  }, [agent.id]);
  const [filesOpen, setFilesOpen] = useState(false);
  const [renamingConversation, setRenamingConversation] = useState(false);
  // Opened from its button, or from the agent menu's Conversations row.
  const [conversationsOpen, setConversationsOpen] = useState(false);
  // Which of its conversations is on screen, beside its name.
  const conversationSwitcher = viewing ? (
    <ConversationSwitcher
      agent={agent}
      viewing={viewing}
      renaming={renamingConversation}
      onRenamingChange={setRenamingConversation}
      open={conversationsOpen}
      onOpenChange={setConversationsOpen}
    />
  ) : null;
  const teamIndependence = useAgentsSelector((s) => s.independence);
  const headerConversations = useAgentsSelector((s) => s.conversations[agent.id]);
  // The quiet header (Julian's pick, 20 Nov; spec-header-dropdown.md): who
  // this is as one button, and behind its ⌄ everything about the agent now,
  // with the only conversation switcher (`AgentHeaderPanel`).
  const quietTitle = viewing ? (
    <span className="agent-chat__quiet">
      <AgentHeaderPanel
        agent={agent}
        viewing={viewing}
        teamIndependence={teamIndependence}
        open={conversationsOpen}
        onOpenChange={setConversationsOpen}
        onEdit={() => actions.onEdit(agent)}
        onEditMemory={() => (actions.onEditMemory ?? actions.onEdit)(agent)}
        onAllTasks={onAllTasks}
        onRetry={onRetry}
        onReview={onReview}
      />
      {agent.paused && (
        <StatusPill tone="idle" className="agent-chat__paused">
          Paused
        </StatusPill>
      )}
      {renamingConversation && (
        <RenameConversation
          agentId={agent.id}
          conversation={
            headerConversations?.items.find((c) => c.id === viewing) ?? {
              id: viewing,
              title: '',
              named: false,
            }
          }
          onClose={() => setRenamingConversation(false)}
          onError={(e) => showToast(formatCommandError(asCommandError(e)), 'error')}
        />
      )}
    </span>
  ) : (
    <span className="agent-chat__quiet">
      <span className="agent-chat__name-button" data-static>
        <AgentKey
          id={agent.id}
          name={agent.name}
          color={agent.color}
          state={agentKeyState(agent)}
          size="sm"
        />
        <h2 className="agent-chat__name">{agent.name}</h2>
      </span>
    </span>
  );
  useCommands(
    () => [
      {
        id: 'agents.scheduleCheckIn',
        title: `Schedule a routine for ${agent.name}…`,
        icon: <RoutineIcon size={14} />,
        category: 'action',
        keywords: ['routine', 'remind', 'every', 'recurring', 'later', 'scheduled'],
        when: () => engineReady,
        run: () => setScheduleOpen(true),
      },
      {
        id: 'agents.whenRoutine',
        title: `Start work for ${agent.name} when something happens…`,
        icon: <RoutineIcon size={14} />,
        category: 'action',
        keywords: [
          'when',
          'trigger',
          'event',
          'github',
          'mention',
          'linear',
          'folder',
          'watch',
          'routine',
        ],
        when: () => engineReady,
        run: () => {
          setScheduleWhen(true);
          setScheduleOpen(true);
        },
      },
      {
        id: 'agents.showUsage',
        title: 'Show usage',
        icon: <ActivityIcon size={14} />,
        category: 'navigation',
        keywords: [
          'usage',
          'limit',
          '5-hour',
          'weekly',
          'context',
          'quota',
          'pace',
          'accounts',
          'reset',
        ],
        when: () => engineReady,
        run: () => setUsageOpen(true),
      },
      {
        id: 'agents.renameConversation',
        title: 'Rename this conversation…',
        icon: <PencilIcon size={14} />,
        category: 'action',
        keywords: ['conversation', 'thread', 'title', 'name', 'chat'],
        when: () => Boolean(viewing),
        run: () => setRenamingConversation(true),
      },
      {
        id: 'agents.files',
        title: `Files shared with ${agent.name}`,
        icon: <PaperclipIcon size={14} />,
        category: 'navigation',
        keywords: ['agents', 'attachments', 'shared', 'downloads', 'report', 'documents'],
        run: () => setFilesOpen(true),
      },
    ],
    [agent.name, engineReady, viewing]
  );

  // A narrow window's header (compact): the agent switcher's button is the
  // quiet name row too — key, name, hint dot — never the description, and no
  // conversation button beside it (spec-header-dropdown.md). The role is the
  // name's tooltip.
  const role = agent.role ? roleWithoutPath(agent.role) : '';
  const compactDot = hintDot(agent);
  const title = (
    <>
      <AgentKey
        id={agent.id}
        name={agent.name}
        color={agent.color}
        state={agentKeyState(agent)}
        size="sm"
      />
      <h2 className="agent-chat__name" title={role || undefined}>
        {agent.name}
      </h2>
      {compactDot && (
        <span className="agent-chat__hint-dot" data-dot={compactDot} aria-hidden="true" />
      )}
    </>
  );

  return (
    <header className="agent-chat__header" data-window-drag>
      {compact && (
        <CompactModeToggle
          mode="agents"
          onProjects={compact.onGoProjects}
          className="agent-chat__mode"
        />
      )}
      {compact ? (
        <LiveAgentSwitcher
          currentId={agent.id}
          title={title}
          label={`${agent.name}. Switch agent`}
          onOpenAgent={onOpenAgent}
          onGoHome={compact.onGoHome}
        />
      ) : (
        <div className="agent-chat__title">{quietTitle}</div>
      )}
      <div className="agent-chat__actions">
        {/* Compact: the title is the agent menu, so it sits with the actions. */}
        {/* Narrow: no conversation button; ⋯ → Conversations opens its list here. */}
        {compact && (
          <span className="agent-chat__conversations-anchor">{conversationSwitcher}</span>
        )}
        <ConversationPagePin agent={agent} conversation={viewing} />
        {/* Nothing to schedule or pick a model for until Claude Code is here. */}
        {engineReady && (
          <span className="agent-chat__anchors" aria-hidden="true">
            <AgentUsageRing agent={agent} open={usageOpen} onOpenChange={setUsageOpen} />
            <AgentSchedulePopover
              agent={agent}
              open={scheduleOpen}
              onOpenChange={openSchedule}
              startWhen={scheduleWhen}
              startEditing={scheduleRoutine}
            />
          </span>
        )}
        <AgentMenu
          agent={agent}
          engineReady={engineReady}
          onTasks={onAllTasks}
          onUsage={() => setUsageOpen(true)}
          onRoutines={() => setScheduleOpen(true)}
          onConversations={viewing ? () => setConversationsOpen(true) : undefined}
          onModel={() => actions.onEdit(agent)}
          onApps={openReach ? () => openReach(agent.id) : undefined}
          teamIndependence={teamIndependence}
          actions={actions}
          onPause={(a, paused) => void setAgentPaused(a.id, paused)}
          onFiles={() => setFilesOpen(true)}
        />
        <AgentFilesModal agent={agent} isOpen={filesOpen} onClose={() => setFilesOpen(false)} />
      </div>
    </header>
  );
}
