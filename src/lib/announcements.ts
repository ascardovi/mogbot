/**
 * A one-time note from us in the Chief's chat, shown once after an update
 * (`components/agents/ChiefAnnouncement`). The words are data: the next one
 * is a new entry with a new id, never new JSX.
 *
 * Answered state is this window's storage, keyed by the announcement's id:
 * losing it costs one more showing, never a wrong state. ⌘K "What changed
 * with agents" shows it again.
 *
 * @module lib/announcements
 */

import { useSyncExternalStore } from 'react';

export type AnnouncementAction = 'plain' | 'feedback' | 'later';

export interface Announcement {
  /** Stable, dated id; a new announcement gets a new one. */
  id: string;
  title: string;
  /** At most three short lines. */
  lines: readonly string[];
  /** Button labels: the main answer, feedback, and putting it away. */
  buttons: Readonly<Record<AnnouncementAction, string>>;
  /** The ⌘K command that shows it again. */
  commandTitle: string;
}

/** The current one. Every word the owner may edit is here. */
export const ANNOUNCEMENT: Announcement = {
  id: '2026-12-plain',
  title: 'Agents were going quiet. That’s fixed',
  lines: [
    'Some of you asked for something and never heard back. Work handed to another agent could finish, or get stuck, without a word. That was a bug on our side.',
    'It’s fixed in this version. There’s also a new, simpler kind of agent that does the whole job itself and tells you when it’s done.',
    'If anything still goes quiet or feels off, tell us. We read every one.',
  ],
  buttons: {
    plain: 'Try a plain agent',
    feedback: 'Send feedback',
    later: 'Not now',
  },
  commandTitle: 'What changed with agents',
};

/** Storage key prefix; the harness writes the full key out (`resetStorage.ts`). */
export const ANNOUNCEMENT_KEY_PREFIX = 'shipstudio.announcement.';
export const announcementKey = (id: string) => `${ANNOUNCEMENT_KEY_PREFIX}${id}`;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function read(id: string): string | null {
  try {
    return window.localStorage.getItem(announcementKey(id));
  } catch {
    return null;
  }
}

export function announcementAnswered(id: string): boolean {
  return read(id) !== null;
}

/** Any of the three answers puts it away for good. */
export function answerAnnouncement(id: string, how: AnnouncementAction): void {
  try {
    window.localStorage.setItem(announcementKey(id), how);
  } catch {
    // Storage blocked: it may show once more; ⌘K has it either way.
  }
  changed();
}

/** ⌘K: show it again in the Chief's chat. */
export function showAnnouncementAgain(id: string): void {
  try {
    window.localStorage.removeItem(announcementKey(id));
  } catch {
    // Storage blocked: nothing was stored, so it is already unanswered.
  }
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether `id` is still waiting for an answer, live across answers and ⌘K. */
export function useAnnouncementPending(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !announcementAnswered(id),
    () => false
  );
}
