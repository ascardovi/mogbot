/**
 * What is true of a conversation right now, stacked over its message box: a card
 * waiting elsewhere, an import, what its engine can't do, dictation blocked.
 *
 * @module components/agents/AgentChatBars
 */

import type { TeamSetupView } from '../../lib/teamSetup';
import { Button } from '../primitives/Button';
import { TextButton } from '../primitives/TextButton';
import { LiveSecretHint } from './AgentComposer';
import { NeedsYouBar } from './NeedsYouQueue';
import { ConversationBar, ConversationBars } from './AgentCard';
import { PhoneSigninBar } from './PhoneSigninBar';
import { useDictation } from './useDictation';
import { blockedCopy, openPrivacySettings } from '../../lib/dictation';
import { type Agent, ENGINE_LABEL } from '../../lib/agents';
import { ImportTalkBar } from './ImportTalkBar';
import { OldTodosCard } from './OldTodosCard';
import { progressLine, SETUP_BAR_TITLE, showTeamSetup } from '../../lib/teamSetup';
import { AreaBoundary } from '../primitives/AreaBoundary';

export function AgentChatBars({
  agent,
  engineReady,
  cantAsk,
  busy,
  needsInPanel,
  waitingHere,
  setup: setupHere,
  dictation,
}: {
  agent: Agent;
  engineReady: boolean;
  /** Its engine can’t stop to ask (`engineCantAsk`); why, when it says. */
  cantAsk: string | null;
  busy: boolean;
  /** The panel beside the chat lists what waits: no bar as well. */
  needsInPanel: boolean;
  /** Cards waiting in this conversation. */
  waitingHere: number;
  setup: TeamSetupView | null;
  dictation: ReturnType<typeof useDictation>;
}) {
  const blocked = dictation.blocked ? blockedCopy(dictation.blocked) : null;
  // In a fixed order. Two at most show; the rest fold. A bar that fails to draw
  // leaves the composer and the history working.
  return (
    <AreaBoundary where="agent-bars" resetKey={agent.id}>
      <ConversationBars
        bars={[
          // The phone is driving a tab in this Mac's Chrome: said in every conversation.
          { id: 'phoneSignin', node: <PhoneSigninBar /> },
          {
            id: 'needsYou',
            // The panel beside the chat lists them: no bar as well.
            node: engineReady && !needsInPanel && (
              <NeedsYouBar agentId={agent.id} here={waitingHere} />
            ),
          },
          { id: 'import', node: agent.isMain && <ImportTalkBar /> },
          {
            // What the import left to do opens its checklist: those
            // logins are on the card, not in Needs you.
            id: 'setup',
            node: setupHere && !setupHere.complete && (
              <ConversationBar
                state="waiting"
                data-testid="team-setup-bar"
                title={SETUP_BAR_TITLE}
                detail={progressLine(setupHere)}
                actions={
                  <Button size="compact" variant="secondary" onClick={showTeamSetup}>
                    Continue
                  </Button>
                }
              />
            ),
          },
          {
            id: 'engine',
            node: engineReady && cantAsk && (
              <ConversationBar
                data-testid="agent-cant-ask"
                title={`${ENGINE_LABEL[agent.engine]} can’t stop to ask you here`}
                detail={`Anything that needs your OK is refused instead. Updating ${ENGINE_LABEL[agent.engine]} fixes this.`}
              />
            ),
          },
          {
            id: 'secret',
            node: engineReady && <LiveSecretHint agentId={agent.id} agentName={agent.name} />,
          },
          {
            // Its open lines from the old task list, once (`old_todos`).
            id: 'oldTodos',
            node: engineReady && !busy && <OldTodosCard key={agent.id} agentId={agent.id} />,
          },
          {
            id: 'dictation',
            node: blocked && (
              <ConversationBar
                role="alert"
                state="waiting"
                title={
                  dictation.preparing === null
                    ? blocked.message
                    : `${blocked.message} ${Math.round(dictation.preparing * 100)}%`
                }
                actions={
                  <>
                    <TextButton onClick={dictation.dismissBlocked}>Dismiss</TextButton>
                    {blocked.settings && (
                      <Button
                        size="compact"
                        variant="secondary"
                        onClick={() => {
                          const url = blocked.settings;
                          if (url) void openPrivacySettings(url);
                        }}
                      >
                        Open System Settings
                      </Button>
                    )}
                  </>
                }
              />
            ),
          },
        ]}
      />
    </AreaBoundary>
  );
}
