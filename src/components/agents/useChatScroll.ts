/**
 * How the chat's history scrolls: it stays with the newest line while you are
 * there, loads and mounts older lines above without moving what you read, and
 * brings a search hit or a card into view.
 *
 * @module components/agents/useChatScroll
 */

import type { RefObject } from 'react';
import type { TeamSetupView } from '../../lib/teamSetup';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFollowBottom } from './useAgentMotion';
import { useNextLine } from './useNextLine';
import { useMessageGaps } from './messageGaps';
import { useRowAnchoring } from './useRowAnchoring';
import { type Agent, type ChatItem, type AgentMessage } from '../../lib/agents';
import { itemIndexOf, itemMessageId, mountStart, newestFrom } from '../../lib/chatMount';
import { loadOlderMessages } from '../../lib/agentsStore';
import { useTeamSetupReveal } from '../../lib/teamSetup';
import { scrollMotion } from '../../lib/motion';
import { markLaunchAfterPaint } from '../../lib/launchMarks';

/** Within this many px of the bottom counts as "at the bottom". */
const STICK_THRESHOLD = 80;

/** Older lines start loading while this many screens of history are still above. */
const LOAD_AHEAD_SCREENS = 1.5;

/**
 * A chat opens with this many of its newest lines in the DOM, and mounts more
 * of what's loaded, this many at a time, as you scroll up: the same steps as
 * a page from the backend (`MESSAGE_PAGE`), until the reader is back at the
 * newest line (`LET_GO_AFTER_MS`).
 * Reopening a chat with thousands of lines loaded mounted all of them, a
 * quarter-second task, before you saw any.
 */
const MOUNT_PAGE = 150;

/** How long the reader stays at the newest line before rows far above are let go. */
const LET_GO_AFTER_MS = 2000;
/** Rows let go per step, and the pause between steps. */
const LET_GO_STEP = 30;
const LET_GO_STEP_MS = 40;

type Mount = (from: string | null | undefined) => void;

/** Which of the loaded lines are in the DOM: `startIndex` on. */
export function useMountedRows(items: ChatItem[], chatKey: string | null) {
  // The lines in the DOM: from `mountFrom` on (all of them when null). Until
  // the chat's lines are in (undefined), the newest page of whatever arrives:
  // decided on an empty chat, null mounted all 5,000 lines of a big one the
  // moment they loaded, and the pane stayed blank while they drew.
  const [mountChoice, setMountFrom] = useState<string | null | undefined>(() =>
    items.length > 0 ? newestFrom(items, MOUNT_PAGE) : undefined
  );
  const mountFrom = mountChoice === undefined ? newestFrom(items, MOUNT_PAGE) : mountChoice;
  // A different conversation's lines: open on its newest page again. Otherwise
  // settled once the lines are in, so lines that arrive later add to it.
  const [mountedKey, setMountedKey] = useState(chatKey);
  if (mountedKey !== chatKey) {
    setMountedKey(chatKey);
    setMountFrom(undefined);
  } else if (mountChoice === undefined && items.length > 0) {
    setMountFrom(newestFrom(items, MOUNT_PAGE));
  }
  const startIndex = useMemo(() => mountStart(items, mountFrom, MOUNT_PAGE), [items, mountFrom]);
  return { startIndex, setMountFrom };
}

export function useChatScroll({
  agent,
  chatKey,
  messages,
  items,
  startIndex,
  setMountFrom,
  hasOlder,
  scrollRef,
  atBottomRef,
  inputRef,
  atBottom,
  setAtBottom,
  newestArrived,
  jumpTo,
  onJumped,
  setupHere,
  setupAt,
}: {
  agent: Agent;
  chatKey: string | null;
  messages: AgentMessage[] | undefined;
  items: ChatItem[];
  startIndex: number;
  setMountFrom: Mount;
  hasOlder: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  atBottomRef: RefObject<boolean>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  atBottom: boolean;
  setAtBottom: (at: boolean) => void;
  /** The newest line came in while the chat was open. */
  newestArrived: boolean;
  jumpTo?: string | null;
  onJumped?: () => void;
  /** "Setting up your team", and its place among the rows (-1: none). */
  setupHere: TeamSetupView | null;
  setupAt: number;
}) {
  const messagesRef = useRef<HTMLDivElement>(null);
  const { follow, isGliding, readerLeft } = useFollowBottom(scrollRef, messagesRef, atBottomRef);
  useRowAnchoring(scrollRef, messagesRef, atBottomRef);
  useNextLine(messagesRef);
  useMessageGaps(messagesRef);

  // Follow new content only if the reader was already at the bottom: glide
  // to a new line, land on the bottom (before paint) on first render. A reply
  // growing is not a new line: it stays pinned without a glide per word.
  const lastItem = items[items.length - 1];
  const lastKey = !lastItem
    ? ''
    : lastItem.type === 'day'
      ? `day-${lastItem.ts}`
      : lastItem.type === 'message'
        ? lastItem.message.id
        : lastItem.messages[0].id;
  const lastKeyRef = useRef(lastKey);
  // Only a new last line asks: anything that merely grows or shrinks (the
  // working line, a reply streaming, a card answered) is the ResizeObserver's
  // in `useFollowBottom`. Asking on every status change read the whole
  // history's layout inside the commit, which was most of a busy chat's cost.
  const newestArrivedRef = useRef(newestArrived);
  useLayoutEffect(() => {
    newestArrivedRef.current = newestArrived;
  }, [newestArrived]);
  useLayoutEffect(() => {
    const isNew = lastKeyRef.current !== lastKey;
    lastKeyRef.current = lastKey;
    if (atBottomRef.current) follow(newestArrivedRef.current && isNew);
  }, [lastKey, follow, atBottomRef]);

  // A new card that asks, landing while you're near the newest line but not
  // on it (reading a little way up): bring its answers into view, once per
  // card. On the newest line the follow above already does; far up, it never
  // yanks you away from what you went back to read.
  const waitingCards = (messages ?? [])
    .filter((m) => m.approval?.status === 'pending')
    .map((m) => m.id)
    .join(' ');
  const hasRows = messages !== undefined && messages.length > 0;
  useEffect(() => {
    if (hasRows) markLaunchAfterPaint('first-chat');
  }, [hasRows]);
  const seenCardsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (messages === undefined) return;
    const ids = waitingCards ? waitingCards.split(' ') : [];
    const seen = seenCardsRef.current;
    seenCardsRef.current = new Set([...(seen ?? []), ...ids]);
    // The cards already waiting when the chat opened aren't new.
    if (!seen) return;
    const fresh = ids.filter((id) => !seen.has(id));
    const id = fresh[fresh.length - 1];
    const el = scrollRef.current;
    if (!id || !el || atBottomRef.current) return;
    const away = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (away > el.clientHeight * 1.5) return;
    const frame = requestAnimationFrame(() => {
      const row = messagesRef.current?.querySelector<HTMLElement>(
        `[data-message-ids~="${CSS.escape(id)}"]`
      );
      row?.scrollIntoView({ block: 'end', behavior: scrollMotion() });
    });
    return () => cancelAnimationFrame(frame);
  }, [waitingCards, messages, atBottomRef, scrollRef]);

  // Older lines load above as you near the top. The line that was first stays
  // exactly where it was on screen: its offset in the content is taken before
  // the load and the scroll moved by however far it was pushed down.
  const anchorRef = useRef<{ firstId: string; el: HTMLElement; offset: number } | null>(null);
  const loadEarlier = useCallback(() => {
    const first = messagesRef.current?.querySelector<HTMLElement>('[data-message-ids]');
    const firstId = messages?.[0]?.id;
    if (!first || !firstId) return;
    // Everything loaded is mounted by now, and so will what arrives be.
    setMountFrom(null);
    anchorRef.current = { firstId, el: first, offset: first.offsetTop };
    // WebKit has no scroll anchoring; Chromium's would add its own correction
    // to ours, so it's off until the page is in.
    const el = scrollRef.current;
    if (el) el.style.overflowAnchor = 'none';
    if (!chatKey) return;
    void loadOlderMessages(chatKey).then(() =>
      // Nothing came (a failed read): stand down.
      requestAnimationFrame(() => {
        if (anchorRef.current?.firstId !== firstId) return;
        anchorRef.current = null;
        if (el) el.style.overflowAnchor = '';
      })
    );
  }, [chatKey, messages, scrollRef, setMountFrom]);
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const el = scrollRef.current;
    // Only once the older lines are in: a reply landing meanwhile isn't it.
    if (!anchor || !el || messages?.[0]?.id === anchor.firstId) return;
    anchorRef.current = null;
    if (anchor.el.isConnected) el.scrollTop += anchor.el.offsetTop - anchor.offset;
    el.style.overflowAnchor = '';
  }, [messages, scrollRef]);

  // Lines already loaded but not yet mounted come in above the same way,
  // before anything is asked of the backend.
  const revealRef = useRef<{ el: HTMLElement; offset: number } | null>(null);
  const revealEarlier = useCallback(() => {
    if (revealRef.current) return;
    const first = messagesRef.current?.querySelector<HTMLElement>('[data-message-ids]');
    const el = scrollRef.current;
    if (!first || !el) return;
    revealRef.current = { el: first, offset: first.offsetTop };
    el.style.overflowAnchor = 'none';
    setMountFrom(newestFrom(items, items.length - startIndex + MOUNT_PAGE));
  }, [items, startIndex, scrollRef, setMountFrom]);
  useLayoutEffect(() => {
    const anchor = revealRef.current;
    const el = scrollRef.current;
    if (!anchor || !el) return;
    revealRef.current = null;
    if (anchor.el.isConnected) el.scrollTop += anchor.el.offsetTop - anchor.offset;
    el.style.overflowAnchor = '';
  }, [startIndex, scrollRef]);

  // Back at the newest line after reading far up: once the reader has stayed
  // there a moment, the lines mounted on the way up are let go again, as a
  // reopened chat would be. They are still loaded, and scrolling up mounts
  // them again. A chat open all day, read back through once, held thousands
  // of rows (130,000 elements at 5,000 lines) until it was closed. Let go a
  // few rows at a time, oldest first: all at once was a two-second task
  // (removing rows is what costs: about 0.4 ms each in Chrome).
  const itemsRef = useRef(items);
  useLayoutEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const mountedCount = items.length - startIndex;
  const lettingGo = useRef(false);
  useEffect(() => {
    if (!atBottom) lettingGo.current = false;
    if (!atBottom || mountedCount <= MOUNT_PAGE * 2) return;
    const step = window.setTimeout(
      () => {
        if (!atBottomRef.current) return;
        lettingGo.current = true;
        const keep = Math.max(MOUNT_PAGE, mountedCount - LET_GO_STEP);
        setMountFrom(newestFrom(itemsRef.current, keep));
      },
      lettingGo.current ? LET_GO_STEP_MS : LET_GO_AFTER_MS
    );
    return () => window.clearTimeout(step);
  }, [atBottom, mountedCount, atBottomRef, setMountFrom]);

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || isGliding()) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD;
    // Following, and the reader didn't move it up: the page moved under it
    // (lines above drawn at their real height, a card's pictures loading).
    // Stay with the newest line.
    if (!bottom && atBottomRef.current && !readerLeft()) {
      follow(false);
      return;
    }
    atBottomRef.current = bottom;
    setAtBottom(bottom);
    if (el.scrollTop >= el.clientHeight * LOAD_AHEAD_SCREENS) return;
    if (startIndex > 0) revealEarlier();
    else if (hasOlder) loadEarlier();
  }, [
    isGliding,
    readerLeft,
    follow,
    hasOlder,
    loadEarlier,
    startIndex,
    revealEarlier,
    atBottomRef,
    scrollRef,
    setAtBottom,
  ]);

  // A search hit: bring its line to the middle and flash it. A line older
  // than what's loaded loads back to it first (once); one that's gone just stops.
  const jumpLoad = useRef<{ id: string; done: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!jumpTo || !messages) return;
    const target = messagesRef.current?.querySelector<HTMLElement>(
      `[data-message-ids~="${CSS.escape(jumpTo)}"]`
    );
    if (!target) {
      // Loaded, but above the lines mounted so far: mount from it.
      const at = itemIndexOf(items, jumpTo);
      if (at >= 0 && at < startIndex) {
        setMountFrom(jumpTo);
        return;
      }
      const load = jumpLoad.current;
      if (load?.id !== jumpTo && hasOlder) {
        const entry = { id: jumpTo, done: false };
        jumpLoad.current = entry;
        void loadOlderMessages(chatKey ?? agent.id, jumpTo).then(() => {
          entry.done = true;
        });
      } else if (load?.id !== jumpTo || load.done) {
        onJumped?.();
      }
      return;
    }
    // The scroll handler settles `atBottom`; until then, don't follow new lines.
    atBottomRef.current = false;
    // A tall row (a card) centred puts its answers below the fold: its bottom
    // edge goes to the bottom of the view instead.
    const view = scrollRef.current?.clientHeight ?? 0;
    const tall = view > 0 && target.offsetHeight > view * 0.6;
    target.scrollIntoView({ block: tall ? 'end' : 'center', behavior: scrollMotion() });
    // Restart the flash if it's already running (the same hit, clicked twice).
    target.removeAttribute('data-flash');
    void target.offsetWidth;
    target.setAttribute('data-flash', '');
    const clear = (e: AnimationEvent) => {
      if (e.animationName !== 'agents-motion-flash') return;
      target.removeAttribute('data-flash');
      target.removeEventListener('animationend', clear);
    };
    target.addEventListener('animationend', clear);
    // Typing goes on in this conversation, not into whatever was clicked.
    inputRef.current?.focus({ preventScroll: true });
    onJumped?.();
  }, [
    jumpTo,
    messages,
    hasOlder,
    agent.id,
    chatKey,
    onJumped,
    items,
    startIndex,
    atBottomRef,
    inputRef,
    scrollRef,
    setMountFrom,
  ]);

  // Continue (the bar, ⌘K, What's in flight): go to the card where it was
  // posted, mounting or loading back to it first, and flash it.
  const setupReveal = useTeamSetupReveal(agent.isMain);
  const setupRevealed = useRef(0);
  useLayoutEffect(() => {
    const ask = setupReveal.ask;
    if (!ask || setupRevealed.current === ask || !setupHere) return;
    const row = messagesRef.current?.querySelector<HTMLElement>('[data-team-setup]');
    if (!row) {
      if (setupAt >= 0 && setupAt < startIndex) {
        const id = items.slice(setupAt).map(itemMessageId).find(Boolean);
        if (id) {
          setMountFrom(id);
          return;
        }
      }
      if (setupAt < 0 && hasOlder && chatKey) {
        void loadOlderMessages(chatKey);
        return;
      }
      setupRevealed.current = ask;
      setupReveal.done();
      return;
    }
    setupRevealed.current = ask;
    setupReveal.done();
    atBottomRef.current = false;
    row.scrollIntoView({ block: 'center', behavior: scrollMotion() });
    row.removeAttribute('data-flash');
    void row.offsetWidth;
    row.setAttribute('data-flash', '');
    const clear = (e: AnimationEvent) => {
      if (e.animationName !== 'agents-motion-flash') return;
      row.removeAttribute('data-flash');
      row.removeEventListener('animationend', clear);
    };
    row.addEventListener('animationend', clear);
  }, [
    setupReveal,
    setupHere,
    setupAt,
    startIndex,
    items,
    hasOlder,
    chatKey,
    atBottomRef,
    setMountFrom,
  ]);

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: scrollMotion() });
  };

  return { messagesRef, onScroll, scrollToBottom };
}
