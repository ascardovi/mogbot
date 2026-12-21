/**
 * What you are in the middle of in one conversation: messages on their way,
 * and what the next one carries (quotes, a reply, "Ask for changes", an edit).
 *
 * An agent has several conversations and one chat component, so this is kept
 * by conversation: what you started in one is never shown in, or sent from,
 * another, and is there again when you come back. An edit and a go-back
 * confirm are dropped on leaving instead, as they always were. The words you
 * are typing are the agent's draft (`composerDraft`), not kept here.
 *
 * @module components/agents/useConversationState
 */

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { AgentMessage, AgentRef, OutgoingAttachment, ResultRef } from '../../lib/agents';
import { sentIn } from '../../lib/agents';
import type { ReplyRef } from '../../lib/replyTo';
import type { DraftAttachment } from './useComposerAttachments';
import type { GoBackAsk } from './AgentGoBack';

/** Something you sent from this chat; `id` once the backend has it. */
export interface Pending {
  key: string;
  text: string;
  ts: number;
  failed: boolean;
  id?: string;
  mentions: AgentRef[];
  /** The conversation it was sent in: it shows there and nowhere else. */
  conversation?: string;
  /** Files still being copied in, shown as staged until the message lands. */
  files?: DraftAttachment[];
  /** A retry's files, already in the agent's home: sent again by path. */
  resend?: OutgoingAttachment[];
  /** "Ask for changes": the result this message asks to revise. */
  revises?: ResultRef;
  /** A reply: the message it answers, shown as a quote until the Mac's own lands. */
  replyTo?: ReplyRef;
}

export function newPending(
  text: string,
  mentions: AgentRef[],
  extra: Partial<Pending> = {}
): Pending {
  return {
    key: `local-${crypto.randomUUID()}`,
    text,
    ts: Date.now(),
    failed: false,
    mentions,
    ...extra,
  };
}

/** What the next message from a conversation carries besides its words. */
export interface Composing {
  /** Quotes wait above the text as chips; sent as blockquotes ahead of it. */
  quotes: string[];
  /** The message being answered: one at a time. */
  replying: ReplyRef | null;
  /** "Ask for changes" on a result card: the next message revises it. */
  revising: ResultRef | null;
  /** The sent message being edited: sending goes back to just before it. */
  editing: AgentMessage | null;
  /** "Fork from here" / "Rewind to here", waiting on its confirm. */
  goBackAsk: GoBackAsk | null;
}

const NOTHING: Composing = {
  quotes: [],
  replying: null,
  revising: null,
  editing: null,
  goBackAsk: null,
};

/** Before the Mac says which conversation is open: moved to it once known. */
const NOT_KNOWN_YET = '';

type All = Record<string, Composing>;

export interface ConversationState extends Composing {
  /** What you sent from the conversation on screen. */
  sent: Pending[];
  /** Everything on its way, in any of the agent's conversations. */
  pending: Pending[];
  setPending: Dispatch<SetStateAction<Pending[]>>;
  /**
   * Change what the next message carries, in the conversation on screen.
   * Stable, so memoised rows can hold it.
   */
  compose: (change: Change) => void;
  /** `compose` for the conversation on screen now, whichever is there later. */
  composeHere: () => (change: Change) => void;
}

type Change = Partial<Composing> | ((now: Composing) => Partial<Composing>);

export function useConversationState(
  viewing: string | null | undefined,
  /** A result handed over from a room, staged as "Ask for changes". */
  handed: () => ResultRef | null
): ConversationState {
  const here = viewing || NOT_KNOWN_YET;
  const [pending, setPending] = useState<Pending[]>([]);
  const [all, setAll] = useState<All>(() => {
    const revising = handed();
    return revising ? { [here]: { ...NOTHING, revising } } : {};
  });

  // The conversation on screen changed. Done while rendering, so the old one's
  // state is never drawn in the new one.
  const [shown, setShown] = useState(here);
  if (shown !== here) {
    setShown(here);
    setAll((was) => arrive(was, here));
  }

  const hereRef = useRef(here);
  useLayoutEffect(() => {
    hereRef.current = here;
  }, [here]);

  const composeIn = useCallback((conversation: string, change: Change) => {
    setAll((was) => {
      const now = was[conversation] ?? NOTHING;
      const next = typeof change === 'function' ? change(now) : change;
      return { ...was, [conversation]: { ...now, ...next } };
    });
  }, []);
  const compose = useCallback((change: Change) => composeIn(hereRef.current, change), [composeIn]);
  const composeHere = useCallback(() => {
    const conversation = hereRef.current;
    return (change: Change) => composeIn(conversation, change);
  }, [composeIn]);

  const sent = useMemo(() => sentIn(pending, viewing), [pending, viewing]);
  return { ...(all[here] ?? NOTHING), sent, pending, setPending, compose, composeHere };
}

/** Another conversation is on screen: edits and confirms go, the rest stays put. */
function arrive(was: All, here: string): All {
  const next: All = {};
  for (const [conversation, composing] of Object.entries(was)) {
    // Started before the Mac said which conversation this is: it is this one.
    const id = conversation === NOT_KNOWN_YET ? here : conversation;
    next[id] = { ...composing, editing: null, goBackAsk: null };
  }
  return next;
}
