/**
 * Our one-time note in the Chief's chat: shown once, put away by any answer,
 * back from ⌘K; never a dead feedback button.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ModalProvider, useModal } from '../../contexts/ModalContext';
import type { AgentMessage } from '../../lib/agents';

const startPlainAgent = vi.hoisted(() => vi.fn());
vi.mock('../../commands/useAgentsCommands', () => ({ startPlainAgent }));
const showToast = vi.hoisted(() => vi.fn());
vi.mock('../../contexts/ToastContext', () => ({ useOptionalToast: () => ({ showToast }) }));

import { announcementShows, ChiefAnnouncement, typedByUser } from './ChiefAnnouncement';
import { ANNOUNCEMENT, announcementKey, showAnnouncementAgain } from '../../lib/announcements';

const KEY = announcementKey(ANNOUNCEMENT.id);

function BugReportOpen() {
  return useModal('bugReport').isOpen ? <div data-testid="bug-report-open" /> : null;
}

const renderCard = (feedback = true) =>
  render(
    <ModalProvider>
      <ChiefAnnouncement feedback={feedback} />
      <BugReportOpen />
    </ModalProvider>
  );

const msg = (kind: AgentMessage['kind'], text: string): AgentMessage => ({
  id: text,
  agentId: 'chief',
  ts: 0,
  kind,
  text,
});

describe('typedByUser', () => {
  it('needs something the user typed, not the greeting or a first-run pick', () => {
    expect(typedByUser([])).toBe(false);
    expect(typedByUser([msg('agent', 'greeting')])).toBe(false);
    expect(typedByUser([msg('agent', 'greeting'), msg('user', 'I’m starting fresh')])).toBe(false);
    expect(typedByUser([msg('user', 'ChatGPT')])).toBe(false);
    expect(typedByUser([msg('agent', 'greeting'), msg('user', 'Build me a site')])).toBe(true);
  });
});

describe('the announcement data', () => {
  it('keeps to a title, at most three lines and three buttons', () => {
    expect(ANNOUNCEMENT.lines.length).toBeLessThanOrEqual(3);
    expect(Object.keys(ANNOUNCEMENT.buttons)).toEqual(['plain', 'feedback', 'later']);
    // No em dashes in the copy.
    const words = [
      ANNOUNCEMENT.title,
      ...ANNOUNCEMENT.lines,
      ...Object.values(ANNOUNCEMENT.buttons),
    ];
    for (const w of words) expect(w).not.toContain('—');
  });
});

describe('ChiefAnnouncement', () => {
  beforeEach(() => {
    localStorage.clear();
    startPlainAgent.mockReset().mockResolvedValue(undefined);
    showToast.mockReset();
  });

  it('shows the title, the lines and the buttons, the main one neutral', () => {
    renderCard();
    expect(screen.getByText(ANNOUNCEMENT.title)).toBeInTheDocument();
    for (const line of ANNOUNCEMENT.lines) expect(screen.getByText(line)).toBeInTheDocument();
    const main = screen.getByRole('button', { name: 'Try a plain agent' });
    expect(main.className).toContain('strong');
    expect(main.className).not.toContain('primary');
    expect(screen.getByRole('button', { name: 'Send feedback' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeInTheDocument();
  });

  it('Try a plain agent makes one, puts the card away, and stays answered', async () => {
    const { unmount } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Try a plain agent' }));
    expect(startPlainAgent).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId('chief-announcement')).not.toBeInTheDocument());
    expect(localStorage.getItem(KEY)).toBe('plain');
    unmount();
    renderCard();
    expect(screen.queryByTestId('chief-announcement')).not.toBeInTheDocument();
  });

  it('a failed plain agent says why and keeps the card', async () => {
    startPlainAgent.mockRejectedValue(new Error('no engine'));
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Try a plain agent' }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.any(String), 'error'));
    expect(screen.getByTestId('chief-announcement')).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('Send feedback opens the bug report form and counts as answered', () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(screen.getByTestId('bug-report-open')).toBeInTheDocument();
    expect(screen.queryByTestId('chief-announcement')).not.toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBe('feedback');
    expect(startPlainAgent).not.toHaveBeenCalled();
  });

  it('Not now puts it away without doing anything else', () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByTestId('chief-announcement')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bug-report-open')).not.toBeInTheDocument();
    expect(startPlainAgent).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBe('later');
  });

  it('has no feedback button when this build has nowhere to send it', () => {
    renderCard(false);
    expect(screen.queryByRole('button', { name: 'Send feedback' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try a plain agent' })).toBeInTheDocument();
  });

  it('⌘K’s “What changed with agents” brings it back', () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByTestId('chief-announcement')).not.toBeInTheDocument();
    act(() => showAnnouncementAgain(ANNOUNCEMENT.id));
    expect(screen.getByTestId('chief-announcement')).toBeInTheDocument();
  });
});

describe('where it shows', () => {
  const typed = [msg('agent', 'greeting'), msg('user', 'Build me a site')];
  const base = {
    isMain: true,
    engineReady: true,
    pending: true,
    busy: false,
    importTalking: false,
    importChoice: 'declined',
    messages: typed,
  };

  it('in the Chief’s chat once the user has typed, until it is answered', () => {
    expect(announcementShows(base)).toBe(true);
    expect(announcementShows({ ...base, pending: false })).toBe(false);
    expect(announcementShows({ ...base, isMain: false })).toBe(false);
    expect(announcementShows({ ...base, engineReady: false })).toBe(false);
  });

  it('not for someone brand new: the greeting alone, or only a first-run pick', () => {
    expect(announcementShows({ ...base, messages: [msg('agent', 'greeting')] })).toBe(false);
    expect(
      announcementShows({
        ...base,
        messages: [msg('agent', 'greeting'), msg('user', 'I’m starting fresh')],
      })
    ).toBe(false);
  });

  it('never while a turn runs or the import question is open', () => {
    expect(announcementShows({ ...base, busy: true })).toBe(false);
    expect(announcementShows({ ...base, importChoice: 'undecided' })).toBe(false);
    expect(announcementShows({ ...base, importChoice: 'bringing' })).toBe(false);
    expect(announcementShows({ ...base, importTalking: true })).toBe(false);
  });

  it('goes ahead of the phone offer: AgentChat holds the offer while it is pending', () => {
    const chat = readFileSync(resolve('src/components/agents/AgentChat.tsx'), 'utf8');
    const from = chat.slice(chat.indexOf('{announcing && <ChiefAnnouncement />}'));
    expect(from.indexOf('!announcementPending')).toBeGreaterThan(-1);
    expect(from.indexOf('!announcementPending')).toBeLessThan(from.indexOf('<ChiefPhoneOffer'));
  });
});

it('the harness quiets it under the same key it is stored at', () => {
  const harness = readFileSync(resolve('src/harness/resetStorage.ts'), 'utf8');
  expect(harness).toContain(`'${KEY}'`);
});
