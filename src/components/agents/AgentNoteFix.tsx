/**
 * A note the app wrote that names one fix, with that fix as a button:
 * "Chrome isn't reachable through Claude's extension. Set up Your Chrome
 * once … · Set up Your Chrome" (`agents/chrome_health.rs`), "This Mac is
 * nearly out of disk space … · Free up space" (`agents/disk.rs`). The words
 * are the Mac's; the button opens where the fix is done, and its label is
 * shared with the phone (`noteFixLabel`).
 *
 * @module components/agents/AgentNoteFix
 */

import { useOpenModal } from '../../contexts/ModalContext';
import { noteFixLabel, type AgentMessage, type NoteFix } from '../../lib/agents';
import {
  requestSettingsSectionOnOpen,
  requestSettingsTabOnOpen,
  type SettingsSectionRequest,
} from '../../lib/settings';
import { TextButton } from '../primitives/TextButton';
import { scrollMotion } from '../../lib/motion';

export { noteFixLabel };

/** Where each fix is done: a part of Settings → Agents. */
const SECTION: Record<Exclude<NoteFix, 'waiting'>, SettingsSectionRequest> = {
  user_chrome: 'agent-user-chrome',
  user_chrome_check: 'agent-user-chrome',
  disk: 'agent-disk',
};

/** "Waiting on you": the first card still open in this chat, brought into view. */
function reviewOpenCards(from: HTMLElement | null) {
  const chat = from?.closest('.agent-chat') ?? document;
  chat
    .querySelector<HTMLElement>('.agent-approval[data-status="pending"]')
    ?.scrollIntoView({ block: 'center', behavior: scrollMotion() });
}

export function NoteFixLine({ message, arrived }: { message: AgentMessage; arrived?: boolean }) {
  const openModal = useOpenModal();
  const fix = message.fix!;
  const open = (e: { currentTarget: HTMLElement }) => {
    if (fix === 'waiting') {
      reviewOpenCards(e.currentTarget);
      return;
    }
    requestSettingsTabOnOpen('agents');
    requestSettingsSectionOnOpen(SECTION[fix as keyof typeof SECTION] ?? 'agent-user-chrome');
    openModal('settings');
  };
  return (
    <div
      className="agent-note"
      data-arrived={arrived || undefined}
      data-message-ids={message.id}
      data-fix={fix}
    >
      {message.text} ·{' '}
      <TextButton className="agent-note__link" onClick={open}>
        {noteFixLabel(fix)}
      </TextButton>
    </div>
  );
}
