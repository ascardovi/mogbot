/**
 * "Needs you" in the panel beside a chat (`AgentActivity.tsx`): the first
 * thing waiting is open as a card with its real answers, the rest are one
 * line each, and a line opens as the card.
 *
 *   Needs you  5
 *   ┌ [key] Client Sites                       ● 11m ┐
 *   │ 3 steps to go live …                           │
 *   │ 1 of 5                      Deny D  Allow all 3 A │
 *   └────────────────────────────────────────────────┘
 *   [key] Lead Gen   Click “Send” on mail.google.com   4m
 *         1 more ›
 *
 * Nothing about answering lives here. A request is the chat's own card
 * (`ApprovalCard`, its guard, its keys, its "Always allow" and note) answered
 * through the same command (`answerApproval`), so the Mac's one-answer gate
 * decides as it does anywhere. A result is its own card (`ActivityResult`):
 * the work at a glance, its details in place, marked seen with "Looks good"
 * (`markResultReviewed`). A result's line carries its picture, when it has one.
 *
 * @module components/agents/ActivityNeeds
 */

import { useCallback, useState } from 'react';
import { Button } from '../primitives/Button';
import { useOptionalToast } from '../../contexts/ToastContext';
import { answerApproval, markResultReviewed } from '../../lib/agents';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { formatAge } from '../../lib/formatAgo';
import { needsLayout, type PanelItem } from '../../lib/teamPanel';
import { ApprovalCard } from './AgentChatItems';
import { ActivityResult } from './ActivityResult';
import { RowThumb } from './ActivityResultParts';
import { MoreRow, Row, RowKey, SectionHead } from './ActivityRows';

interface NeedsProps {
  items: PanelItem[];
  /** The team's panel names whose each is; an agent's own doesn't. */
  team: boolean;
  /** What the count counts, when it isn't plain (`needsNote`). */
  note?: string;
  now: number;
  /** Answered here: gone from the list at once, before the Mac's line catches up. */
  onGone: (key: string) => void;
  /** Opens the chat at a line: a result's card, a failed turn. */
  onOpen?: (item: PanelItem) => void;
}

export function ActivityNeeds({ items, team, note, now, onGone, onOpen }: NeedsProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { showToast } = useOptionalToast();
  const fail = useCallback(
    (error: unknown) => showToast(formatCommandError(asCommandError(error)), 'error'),
    [showToast]
  );
  if (items.length === 0) return null;
  const { open, position, rows, more } = needsLayout(items, openKey, all);
  if (!open) return null;

  const looksGood = async (item: Extract<PanelItem, { kind: 'result' }>) => {
    try {
      await markResultReviewed(item.agent.id, item.card.id, item.card.version);
      onGone(item.key);
    } catch (error) {
      fail(error);
    }
  };
  const age = (
    <span className="activity-card__age">
      <i className="activity-dot" data-tone="wait" aria-hidden />
      Waiting {formatAge(open.ts, now)}
    </span>
  );
  // Its place among what waits: said only when there is more than one.
  const at = items.length > 1 ? `${position} of ${items.length}` : '';
  const place = at ? <span className="activity-card__at">{at}</span> : null;
  return (
    <section aria-label={`Needs you: ${items.length}`} className="activity-needs">
      <SectionHead label="Needs you" count={items.length} right={note || undefined} />
      <div
        className="agent-card activity-card"
        data-kind={open.kind}
        data-who={team || undefined}
        data-open-card
        key={open.key}
      >
        {team ? (
          <p className="activity-card__who">
            <RowKey agent={open.agent} />
            <span className="activity-row__name">{open.agent.name}</span>
            {age}
          </p>
        ) : (
          age
        )}
        {open.kind === 'card' && (
          <>
            <ApprovalCard
              message={open.message}
              agentName={open.agent.name}
              paused={open.agent.status.state === 'idle'}
              arrived={false}
              onAnswer={async (requestId, allow, always, note, choice) => {
                try {
                  await answerApproval(
                    open.message.agentId,
                    requestId,
                    allow,
                    always,
                    note,
                    choice
                  );
                } catch (error) {
                  fail(error);
                  return false;
                }
                onGone(open.key);
                return true;
              }}
            />
            {place}
          </>
        )}
        {open.kind === 'result' && (
          <ActivityResult
            agent={open.agent}
            message={open.message}
            card={open.card}
            place={at}
            onOpenChat={onOpen ? () => onOpen(open) : undefined}
            onLooksGood={() => void looksGood(open)}
            onAsked={() => onGone(open.key)}
            onError={fail}
          />
        )}
        {(open.kind === 'failed' || open.kind === 'asks') && (
          <>
            <p className="activity-card__ask">{open.text}</p>
            <div className="activity-card__foot">
              {place}
              <span className="activity-card__actions">
                {onOpen && (
                  <Button tabIndex={0} variant="secondary" data-open onClick={() => onOpen(open)}>
                    Open chat
                    <kbd className="agent-approval__key" aria-hidden>
                      O
                    </kbd>
                  </Button>
                )}
              </span>
            </div>
          </>
        )}
      </div>
      {rows.map((item) => (
        <Row
          key={item.key}
          agent={team ? item.agent : undefined}
          tone="wait"
          bad={item.kind === 'failed'}
          text={item.text}
          thumb={
            item.kind === 'result' ? <RowThumb agent={item.agent} card={item.card} /> : undefined
          }
          time={formatAge(item.ts, now)}
          label={`${team ? `${item.agent.name}: ` : ''}${item.text}. Waiting ${formatAge(item.ts, now)}. Open it`}
          onClick={() => setOpenKey(item.key)}
        />
      ))}
      {more > 0 && <MoreRow label={`Show ${more} more`} onClick={() => setAll(true)} />}
    </section>
  );
}
