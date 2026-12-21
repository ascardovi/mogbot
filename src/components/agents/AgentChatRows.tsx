/**
 * The history's rows: which component draws each kind of line. Only that; what
 * the lines are and in what order is `buildChatItems`.
 *
 * @module components/agents/AgentChatRows
 */

import type { ReactElement } from 'react';
import { type ComponentProps } from 'react';
import { WaitingLine } from './NeedsYouQueue';
import { type DraftAttachment } from './useComposerAttachments';
import { isEmptyAgentLine, wordsSayNothing } from '../../../packages/companion-protocol/src';
import {
  AgentBubble,
  ApprovalCard,
  DayDivider,
  CheckInLine,
  ConnectorBubble,
  ErrorLine,
  NoteLine,
  PeerGroup,
  UserBubble,
} from './AgentChatItems';
import { DecideCards } from './AgentAdmin';
import { ChangeCard } from './AgentProject';
import { ResultCardView } from './AgentResult';
import { SessionCard } from './AgentSession';
import { RoomFoldLine } from './AgentRoomParts';
import {
  isHanded,
  isHeard,
  type Agent,
  type AgentTurn,
  type ChatItem,
  type AgentMessage,
  type ResultRef,
} from '../../lib/agents';

/** The row of a message sent while dictation still tidies it (useDictation `holdOnSend`). */
export const HELD_ID = 'dictation-held';

export interface ChatRows {
  items: ChatItem[];
  startIndex: number;
  arrivedAt: (index: number) => boolean;
  onOpenAgent: (agentId: string) => void;
  jumpTo: string | null | undefined;
  livePeerLines: ReadonlySet<string>;
  drivingId: string | null;
  aliases: ReadonlyMap<string, string>;
  rowAgent: Agent;
  failed: ReadonlySet<string>;
  sending: ReadonlyMap<string, DraftAttachment[]>;
  retry: (key: string) => void;
  queuedId: string | null | undefined;
  localIds: ReadonlySet<string>;
  turn: AgentTurn;
  interruptNow: (messageId: string) => void;
  driven: boolean;
  colorwayOf: ComponentProps<typeof UserBubble>['colorwayOf'];
  onRemember: (message: AgentMessage) => void;
  goBack: ComponentProps<typeof UserBubble>['goBack'];
  onGoBack: ComponentProps<typeof UserBubble>['onGoBack'];
  newestResult: ReadonlySet<string>;
  askForChanges: (ref: ResultRef) => void;
  onPreview: ComponentProps<typeof ResultCardView>['onPreview'];
  chiefScripts: boolean;
  firstShownId: string | undefined;
  stacked: AgentMessage[] | null | undefined;
  needsInPanel: boolean;
  rowsPaused: boolean;
  onAnswer: ComponentProps<typeof ApprovalCard>['onAnswer'];
  similar: ReadonlyMap<string, { index: number; total: number }>;
  engine: Agent['engine'];
  onSignIn: () => void;
  onInstall: () => void;
  retryId: string | null;
  retryLast: () => void;
  retryLater: ComponentProps<typeof ErrorLine>['onRetryAt'];
  checkIns: Agent['checkIns'];
  existing: ReadonlySet<string>;
  liveCopyCard: string | null | undefined;
  copyAgent: Agent | undefined;
}

export function chatRows({
  items,
  startIndex,
  arrivedAt,
  onOpenAgent,
  jumpTo,
  livePeerLines,
  drivingId,
  aliases,
  rowAgent,
  failed,
  sending,
  retry,
  queuedId,
  localIds,
  turn,
  interruptNow,
  driven,
  colorwayOf,
  onRemember,
  goBack,
  onGoBack,
  newestResult,
  askForChanges,
  onPreview,
  chiefScripts,
  firstShownId,
  stacked,
  needsInPanel,
  rowsPaused,
  onAnswer,
  similar,
  engine,
  onSignIn,
  onInstall,
  retryId,
  retryLast,
  retryLater,
  checkIns,
  existing,
  liveCopyCard,
  copyAgent,
}: ChatRows): (ReactElement | null)[] {
  return items.slice(startIndex).map((item, at) => {
    const index = startIndex + at;
    if (item.type === 'day')
      return <DayDivider key={`day-${item.ts}`} ts={item.ts} arrived={arrivedAt(index)} />;
    const arrived = arrivedAt(index);
    if (item.type === 'room') {
      return (
        <RoomFoldLine
          key={item.messages[0].id}
          roomId={item.roomId}
          messages={item.messages}
          arrived={arrived}
          onOpenRoom={onOpenAgent}
        />
      );
    }
    if (item.type === 'peer-group') {
      return (
        <PeerGroup
          key={item.messages[0].id}
          peer={item.peer}
          messages={item.messages}
          onOpenPeer={onOpenAgent}
          arrived={arrived}
          reveal={Boolean(jumpTo && item.messages.some((p) => p.id === jumpTo))}
          live={livePeerLines.has(item.messages[0].id)}
          driving={item.messages[0].id === drivingId}
        />
      );
    }
    const m = item.message;
    switch (m.kind) {
      case 'user':
        return (
          <UserBubble
            key={aliases.get(m.id) ?? m.id}
            message={m}
            agent={rowAgent}
            arrived={arrived}
            failed={failed.has(m.id)}
            sending={sending.get(m.id)}
            tidying={m.id === HELD_ID}
            onRetry={retry}
            queued={m.id === queuedId && !localIds.has(m.id) && m.id !== HELD_ID}
            handed={m.id === queuedId && isHanded(m, turn)}
            heard={isHeard(m, turn)}
            onInterrupt={interruptNow}
            driven={driven}
            colorwayOf={colorwayOf}
            onRemember={onRemember}
            goBack={localIds.has(m.id) ? undefined : goBack}
            onGoBack={onGoBack}
          />
        );
      case 'agent':
        if (m.result) {
          return (
            <ResultCardView
              key={m.id}
              message={m}
              card={m.result}
              agent={rowAgent}
              newest={newestResult.has(m.id)}
              onAskForChanges={askForChanges}
              onPreview={onPreview}
              arrived={arrived}
              work={m.work}
            />
          );
        }
        if (m.decide?.length) {
          return (
            <div key={m.id} className="agent-decide-message">
              {/* A copy with no words of its own: just the cards. */}
              {!wordsSayNothing(m.text) && (
                <AgentBubble
                  message={m}
                  arrived={arrived}
                  agent={rowAgent}
                  onRemember={onRemember}
                />
              )}
              <DecideCards message={m} />
            </div>
          );
        }
        // An old blank or "[nothing new]" line: never an empty bubble.
        if (isEmptyAgentLine(m)) return null;
        return (
          <AgentBubble
            key={m.id}
            message={m}
            arrived={arrived}
            agent={rowAgent}
            onRemember={onRemember}
            scripted={chiefScripts && !m.work && (m.id === firstShownId || isGuideLine(m))}
          />
        );
      case 'approval':
        if (stacked?.some((c) => c.id === m.id)) {
          return m.id === stacked[stacked.length - 1].id ? (
            <WaitingLine key={m.id} cards={stacked} arrived={arrived} inPanel={needsInPanel} />
          ) : null;
        }
        return (
          <ApprovalCard
            key={m.id}
            message={m}
            agentName={rowAgent.name}
            // Only a card still waiting says it paused the turn.
            paused={rowsPaused && m.approval?.status === 'pending'}
            onAnswer={onAnswer}
            arrived={arrived}
            series={similar.get(m.id)}
          />
        );
      case 'error':
        return (
          <ErrorLine
            key={m.id}
            message={m}
            arrived={arrived}
            agent={rowAgent}
            engine={engine}
            onSignIn={onSignIn}
            onInstall={onInstall}
            onRetry={m.id === retryId ? retryLast : undefined}
            onRetryAt={retryLater}
            retryScheduled={Boolean(
              m.failure?.resetsAt && retryScheduledAt(checkIns, m.failure.resetsAt)
            )}
          />
        );
      case 'check_in':
        return <CheckInLine key={m.id} message={m} arrived={arrived} />;
      case 'from_agent':
      case 'sent_to_agent':
        // Only an import conversation's lines stand alone (`buildChatItems`).
        return <ConnectorBubble key={m.id} message={m} arrived={arrived} />;
      case 'note':
        return (
          <NoteLine
            key={m.id}
            message={m}
            arrived={arrived}
            agent={rowAgent}
            onOpenPeer={m.peer && existing.has(m.peer.id) ? onOpenAgent : undefined}
          />
        );
      case 'changes':
        return (
          <ChangeCard
            key={m.id}
            message={m}
            arrived={arrived}
            agent={m.id === liveCopyCard ? copyAgent : undefined}
            live={m.id === liveCopyCard}
            owner={rowAgent}
            newestResult={newestResult.has(m.id)}
            onAskForChanges={askForChanges}
          />
        );
      case 'session':
        return <SessionCard key={m.id} message={m} agent={rowAgent} arrived={arrived} />;
      default:
        return null;
    }
  });
}

/** A one-time check-in already waits for that reset: the retry is scheduled. */
function retryScheduledAt(checkIns: Agent['checkIns'], at: number): boolean {
  return (checkIns ?? []).some((c) => !c.repeat && !c.paused && Math.abs(c.nextAt - at) < 120_000);
}

function guideItems(m: AgentMessage) {
  return (m.blocks as { items?: Array<{ kind?: string; step?: string }> } | undefined)?.items;
}

/** The Chief's "what do you want me to do?" after "I'm starting fresh" (`agents::guide::fresh`). */
export function isFreshAsk(m: AgentMessage): boolean {
  return !!guideItems(m)?.some((b) => b.kind === 'guide' && b.step === 'fresh');
}

/** One of the Chief's scripted first-run lines (`agents::guide`). */
function isGuideLine(m: AgentMessage): boolean {
  return !!guideItems(m)?.some((b) => b.kind === 'guide');
}
