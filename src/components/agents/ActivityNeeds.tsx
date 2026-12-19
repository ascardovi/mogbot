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
 * decides as it does anywhere. A result is marked seen with "Looks good"
 * (`markResultReviewed`); asking for changes is on its card in the chat,
 * which Open goes to.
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
import { MoreRow, Row, RowKey, SectionHead } from './ActivityRows';

/** "2 files · it says it checked 3 things · 2 not verified": only the parts there are. */
export function resultFacts(item: Extract<PanelItem, { kind: 'result' }>): string {
  const { items = [], checked = [], notVerified = [] } = item.card;
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return [
    items.length > 0 ? n(items.length, 'item', 'items') : '',
    checked.length > 0 ? `it says it checked ${n(checked.length, 'thing', 'things')}` : '',
    notVerified.length > 0 ? `${notVerified.length} not verified` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

interface NeedsProps {
  items: PanelItem[];
  /** The team's panel names whose each is; an agent's own doesn't. */
  team: boolean;
  now: number;
  /** Answered here: gone from the list at once, before the Mac's line catches up. */
  onGone: (key: string) => void;
  /** Opens the chat at a line: a result's card, a failed turn. */
  onOpen?: (item: PanelItem) => void;
}

export function ActivityNeeds({ items, team, now, onGone, onOpen }: NeedsProps) {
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
      <span className="sr-only">Waiting </span>
      {formatAge(open.ts, now)}
    </span>
  );
  const place = <span className="activity-card__at">{`${position} of ${items.length}`}</span>;
  return (
    <section aria-label={`Needs you: ${items.length}`} className="activity-needs">
      <SectionHead label="Needs you" count={items.length} />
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
          <>
            <p className="activity-card__ask">{open.card.title}</p>
            {open.card.summary && <p className="activity-card__line">{open.card.summary}</p>}
            {resultFacts(open) && <p className="activity-card__why">{resultFacts(open)}</p>}
            <div className="activity-card__foot">
              {place}
              <span className="activity-card__actions">
                {onOpen && (
                  <Button tabIndex={0} variant="secondary" data-open onClick={() => onOpen(open)}>
                    Open
                    <kbd className="agent-approval__key" aria-hidden>
                      O
                    </kbd>
                  </Button>
                )}
                <Button
                  tabIndex={0}
                  variant="strong"
                  data-looks-good
                  onClick={() => void looksGood(open)}
                >
                  Looks good
                  <kbd className="agent-approval__key" aria-hidden>
                    A
                  </kbd>
                </Button>
              </span>
            </div>
          </>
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
          time={formatAge(item.ts, now)}
          label={`${team ? `${item.agent.name}: ` : ''}${item.text}. Open it`}
          onClick={() => setOpenKey(item.key)}
        />
      ))}
      {more > 0 && <MoreRow label={`${more} more`} onClick={() => setAll(true)} />}
    </section>
  );
}
