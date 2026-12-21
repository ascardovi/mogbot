/**
 * The panel beside the chat that shows what a turn is doing: when it opens by
 * itself, whether it fits, and its command.
 *
 * @module components/agents/useChatActivity
 */

import { useMemo } from 'react';
import { ListIcon } from '@/components/icons';
import {
  ACTIVITY_HOME,
  showsNeeds,
  useActivityPanel,
  useFitsBeside,
  useTeamArrivals,
} from './AgentActivity';
import { usePanelBesidePreview } from './usePanelBesidePreview';
import { useCommands } from '../../commands/useCommands';
import type { Agent } from '../../lib/agents';

export function useChatActivity(agent: Agent, chatKey: string | null) {
  // What a turn is doing, beside the chat: one panel, for this conversation.
  // It opens by itself on the running turn's first step, where it fits.
  const [dockRef, panelFits] = useFitsBeside();
  const liveTurn = agent.status.state === 'idle' ? undefined : agent.status.work?.startedAt;
  const liveSteps = agent.status.work?.stepCount ?? 0;
  // On the Chief's chat it is the team's: it also opens when something new
  // needs you or anyone starts working.
  const teamArrivals = useTeamArrivals(agent.isMain);
  const autoActivity = useMemo(
    () => ({
      turn:
        liveTurn !== undefined && liveSteps > 0 ? { agentId: agent.id, startedAt: liveTurn } : null,
      fits: panelFits,
      team: teamArrivals,
    }),
    [agent.id, liveTurn, liveSteps, panelFits, teamArrivals]
  );
  // Beside an open preview with no room for it, it is tucked, not laid over the chat.
  const activityPanel = usePanelBesidePreview(useActivityPanel(chatKey, autoActivity));
  const showActivity = activityPanel.api.toggle;
  // Its requests are open as cards in the panel: the chat says them quietly.
  const needsInPanel = showsNeeds(activityPanel.target, agent);
  const panelOpen = activityPanel.target !== null;
  useCommands(
    () => [
      {
        id: 'agents.showActivity',
        title: agent.isMain ? 'Show the team panel' : 'Show what it’s doing',
        icon: <ListIcon size={14} />,
        category: 'action',
        keywords: [
          'activity',
          'steps',
          'live',
          'feed',
          'working',
          'progress',
          'watch',
          'team',
          'needs you',
          'done',
          'panel',
        ],
        // Open already, it would close it: the panel's own button does that.
        when: () => !panelOpen || !needsInPanel,
        run: () => {
          // Open on another page (an agent's steps, a finished turn): back to its first.
          if (panelOpen) activityPanel.api.show(ACTIVITY_HOME);
          else showActivity(ACTIVITY_HOME);
        },
      },
    ],
    [agent.isMain, panelOpen, needsInPanel, showActivity, activityPanel.api]
  );
  return { dockRef, activityPanel, needsInPanel };
}
