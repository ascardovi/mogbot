/**
 * A one-time note from us in the Chief's chat, after an update: what went
 * wrong, what changed, one thing to try and a way to tell us. The words are
 * data (`lib/announcements`), so the next one is a new entry, not new JSX.
 *
 * `AgentChat` decides where: the Chief's chat only, once the user has typed
 * something there (someone brand new never had the problem and shouldn't
 * open on an apology), never with the import question open or a turn
 * running, and ahead of the phone offer (one question at a time).
 *
 * Any of the three answers puts it away: "Try a plain agent" makes one and
 * opens its chat (⌘K "New plain agent", the same function), "Send feedback"
 * opens the bug report form (hidden when this build has nowhere to send it,
 * `ISSUE_REPORTS_ENABLED`; cancelling the form doesn't bring the card back),
 * "Not now" just puts it away. ⌘K "What changed with agents" shows it again.
 *
 * Desk only: the phone draws its chat from the Mac's messages, and this
 * card isn't one.
 *
 * @module components/agents/ChiefAnnouncement
 */

import { useState } from 'react';
import { InfoIcon } from '@/components/icons';
import { Button } from '../primitives/Button';
import { AgentCard } from './AgentCard';
import { useOpenModal } from '../../contexts/ModalContext';
import { useOptionalToast } from '../../contexts/ToastContext';
import { startPlainAgent } from '../../commands/useAgentsCommands';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { ISSUE_REPORTS_ENABLED } from '../../lib/issueReports';
import {
  ANNOUNCEMENT,
  answerAnnouncement,
  useAnnouncementPending,
  type Announcement,
  type AnnouncementAction,
} from '../../lib/announcements';
import type { AgentMessage } from '../../lib/agents';

/**
 * The Chief's first-run buttons record the user's pick as their own message
 * (`agents::guide`: "I'm starting fresh", or the assistant they bring agents
 * from). Those are clicks, not something typed.
 */
const SCRIPTED_PICKS = new Set([
  'I\u2019m starting fresh',
  'Grok',
  'ChatGPT',
  'Claude',
  'Another assistant',
]);

/** Whether the user has typed something to the Chief, not only clicked its first-run picks. */
export function typedByUser(messages: readonly AgentMessage[]): boolean {
  return messages.some((m) => m.kind === 'user' && !SCRIPTED_PICKS.has(m.text.trim()));
}

/**
 * Where it shows: the Chief's chat, its engine ready, once the user has typed
 * there, never mid-turn and never with the import question open or an import
 * running. `AgentChat` holds the phone offer back while it is pending.
 */
export function announcementShows(c: {
  isMain: boolean;
  engineReady: boolean;
  pending: boolean;
  busy: boolean;
  importTalking: boolean;
  importChoice: string | null | undefined;
  messages: readonly AgentMessage[];
}): boolean {
  return (
    c.isMain &&
    c.engineReady &&
    c.pending &&
    !c.busy &&
    !c.importTalking &&
    c.importChoice !== 'undecided' &&
    c.importChoice !== 'bringing' &&
    typedByUser(c.messages)
  );
}

export function ChiefAnnouncement({
  announcement = ANNOUNCEMENT,
  feedback = ISSUE_REPORTS_ENABLED,
}: {
  announcement?: Announcement;
  /** Whether this build can take a report; false hides the button, never a dead one. */
  feedback?: boolean;
}) {
  const pending = useAnnouncementPending(announcement.id);
  const openModal = useOpenModal();
  const { showToast } = useOptionalToast();
  const [busy, setBusy] = useState(false);
  if (!pending) return null;

  const answer = (how: AnnouncementAction) => {
    if (how === 'plain') {
      setBusy(true);
      startPlainAgent()
        .then(() => answerAnnouncement(announcement.id, how))
        .catch((e: unknown) => showToast(formatCommandError(asCommandError(e)), 'error'))
        .finally(() => setBusy(false));
      return;
    }
    answerAnnouncement(announcement.id, how);
    if (how === 'feedback') openModal('bugReport');
  };

  const { buttons } = announcement;
  return (
    <AgentCard
      className="agent-announcement"
      data-testid="chief-announcement"
      icon={<InfoIcon size={14} />}
      title={announcement.title}
      actions={
        <>
          <Button
            variant="secondary"
            size="compact"
            disabled={busy}
            onClick={() => answer('later')}
          >
            {buttons.later}
          </Button>
          {feedback && (
            <Button
              variant="secondary"
              size="compact"
              disabled={busy}
              onClick={() => answer('feedback')}
            >
              {buttons.feedback}
            </Button>
          )}
          <Button
            variant="strong"
            size="compact"
            disabled={busy}
            onClick={() => answer('plain')}
            data-announcement-main
          >
            {buttons.plain}
          </Button>
        </>
      }
    >
      {announcement.lines.slice(0, 3).map((line) => (
        <p key={line} className="agent-announcement__line">
          {line}
        </p>
      ))}
    </AgentCard>
  );
}
