/**
 * What a turn is doing, in a panel beside the chat: the way in from the live
 * row above the composer ("Running npm test · 8 steps · 3m 1s  View ›") and
 * from "Worked 26s · 1 step" under a reply. One panel, one turn at a time:
 *
 *   [key] Acme Site                         Stop   ×
 *         Working · 3m 1s
 *   ------------------------------------------------
 *   steps, oldest first, the newest at the bottom
 *
 * It opens by itself when the chat's running turn takes its first step
 * (`useActivityPanel`), where it fits beside the chat and until the user
 * closes it. It follows the bottom while the turn runs unless the reader
 * scrolls up, stays open when the turn ends (then shows the finished turn),
 * and closes on Esc. Nothing here is a new stream: the live turn is the agent's own
 * status in the store, a finished one is the work kept under its reply.
 *
 * @module components/agents/AgentActivity
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CloseIcon } from '@/components/icons';
import { Button } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { plainActivity, type Agent, type AgentMessage, type TurnWork } from '../../lib/agents';
import { formatDuration } from '../../../packages/companion-protocol/src/work';
import { workSummary } from '../../lib/agentWork';
import { AgentKey } from './AgentKey';
import { useLiveStep } from './AgentLiveStep';
import { WorkMenu } from './AgentWorkMenu';
import { FinishedSteps, StepIcon, StepList, useHelper, useTurnChatter } from './AgentWork';
import { TextButton } from '../primitives/TextButton';
import { useFollowBottom, usePresence } from './useAgentMotion';
import { useLocalStorageFlag } from '../../hooks/useLocalStorageFlag';

/** A finished turn, as the line it is kept under knows it. */
export interface KeptTurn {
  work: TurnWork;
  agent: Agent;
  messageId: string;
  ownerId: string;
}

/** The turn the panel shows: whose, and when it began. */
export interface ActivityTarget {
  agentId: string;
  startedAt: number;
  /** Opened from under a reply: that turn, whatever runs now. */
  kept?: KeptTurn;
  /** It opened by itself: focus stays where the user was. */
  auto?: boolean;
}

interface ActivityApi {
  target: ActivityTarget | null;
  /** Opens the panel on a turn; the same turn again closes it. */
  toggle: (target: ActivityTarget) => void;
}

const ActivityContext = createContext<ActivityApi | null>(null);
export const ActivityProvider = ActivityContext.Provider;
/** Null where no panel can open (a card outside a chat). */
export const useActivity = () => useContext(ActivityContext);

export const showsTurn = (target: ActivityTarget | null, agentId: string, startedAt: number) =>
  target?.agentId === agentId && target.startedAt === startedAt;

/** Whether the panel opens by itself: one choice, for every chat. */
export const ACTIVITY_AUTO_KEY = 'shipstudio.agents.activityAuto';

/** Wider than this the panel sits beside the chat (agents-work.css's container query). */
export const ACTIVITY_DOCK_MIN = 860;

/** The running turn a chat offers to show by itself, and whether there is room. */
export interface AutoActivity {
  /** The chat's running turn once it has a step; null while it only thinks. */
  turn: { agentId: string; startedAt: number } | null;
  /** The panel fits beside the chat (`useFitsBeside`); over it, it never opens itself. */
  fits: boolean;
}

/** The first running turn with a step, the longest-running first (a room has several). */
export function autoTurn(agents: Agent[]): AutoActivity['turn'] {
  let first: TurnWork | undefined;
  let whose = '';
  for (const a of agents) {
    const work = a.status.state === 'idle' ? undefined : a.status.work;
    if (!work || work.stepCount === 0) continue;
    if (!first || work.startedAt < first.startedAt) [first, whose] = [work, a.id];
  }
  return first ? { agentId: whose, startedAt: first.startedAt } : null;
}

/** A ref for the chat's dock, and whether the panel fits beside the chat in it. */
export function useFitsBeside(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [fits, setFits] = useState(false);
  // Before paint: a chat opened mid-turn is first drawn with its panel.
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setFits(el.clientWidth > ACTIVITY_DOCK_MIN);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(read);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [el]);
  return [setEl, fits];
}

/**
 * The panel's state for one chat. `resetKey` is the conversation shown: a
 * different one closes the panel, or moves it to that chat's running turn.
 * Closing puts focus back where it was.
 *
 * With `auto`, the panel opens by itself when the chat's running turn takes
 * its first step, without taking focus, and only where it fits beside the
 * chat. It is the user's panel: closing it on a turn that opened this way (or
 * on the running one) keeps it closed everywhere, until they open a running
 * turn again from the row or the palette. A turn opened from under a reply is
 * theirs to read: it is never replaced, and closing it changes nothing.
 */
export function useActivityPanel(resetKey: string | null, auto?: AutoActivity) {
  const [wantsAuto, setWantsAuto] = useLocalStorageFlag(ACTIVITY_AUTO_KEY, true);
  const fits = auto?.fits ?? false;
  const offer = fits && wantsAuto ? (auto?.turn ?? null) : null;
  const offerKey = offer ? `${offer.agentId}:${offer.startedAt}` : null;
  const [target, setTarget] = useState<ActivityTarget | null>(null);
  const [key, setKey] = useState(resetKey);
  const [offered, setOffered] = useState<string | null>(null);
  if (key !== resetKey) {
    setKey(resetKey);
    setOffered(offerKey);
    setTarget(offer ? { ...offer, auto: true } : null);
  } else if (offered !== offerKey) {
    setOffered(offerKey);
    if (offer) {
      if (!target?.kept && !showsTurn(target, offer.agentId, offer.startedAt)) {
        setTarget({ ...offer, auto: true });
      }
    } else if (target?.auto && auto && !fits) {
      // The window narrowed: it would lie over the chat it opened beside.
      setTarget(null);
    }
  }
  const opener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    if (target && !target.kept) setWantsAuto(false);
    setTarget(null);
    if (opener.current?.isConnected) opener.current.focus();
    opener.current = null;
  }, [target, setWantsAuto]);
  const toggle = useCallback(
    (next: ActivityTarget) => {
      if (showsTurn(target, next.agentId, next.startedAt)) {
        if (!target?.kept) setWantsAuto(false);
        setTarget(null);
        return;
      }
      opener.current = document.activeElement as HTMLElement | null;
      if (!next.kept) setWantsAuto(true);
      setTarget(next);
    },
    [target, setWantsAuto]
  );
  const api = useMemo(() => ({ target, toggle }), [target, toggle]);
  return { api, target, close };
}

interface ActivityPanelProps {
  target: ActivityTarget;
  /** The chat's lines: where a turn that just ended is found. */
  messages: AgentMessage[];
  /** The chat's own Stop, when it offers one for this turn. */
  onStop?: () => void;
  /** What this chat's agent waits on the user for, and the way to its card. */
  needsOk?: { line: string; onReview: () => void };
  onClose: () => void;
  /** Closing: it fades out, then `onExited` takes it away. */
  leaving?: boolean;
  onExited?: () => void;
}

/**
 * The panel in the chat's dock: there while a turn is shown, and for the
 * moment it takes to leave after (`usePresence`; at once with reduced motion).
 */
export function ActivityDock({
  target,
  ...rest
}: Omit<ActivityPanelProps, 'target' | 'leaving' | 'onExited'> & {
  target: ActivityTarget | null;
}) {
  const presence = usePresence(target !== null);
  const [last, setLast] = useState(target);
  if (target && target !== last) setLast(target);
  const shown = target ?? last;
  if (!presence.mounted || !shown) return null;
  return (
    <ActivityPanel
      target={shown}
      leaving={presence.leaving}
      onExited={presence.onExited}
      {...rest}
    />
  );
}

/** How a turn that is over ended, from the line it is kept under (the phone's `turnEnd`). */
function endedWord(line: AgentMessage | undefined): string {
  if (line?.stopped) return 'Stopped';
  if (line?.kind === 'error' || line?.failure) return 'Didn’t finish';
  return 'Finished';
}

const STICK_PX = 24;

export function ActivityPanel({
  target,
  messages,
  onStop,
  needsOk,
  onClose,
  leaving,
  onExited,
}: ActivityPanelProps) {
  const stored = useHelper(target.agentId);
  const agent = stored ?? target.kept?.agent ?? null;
  const running =
    !target.kept && stored && stored.status.state !== 'idle' ? stored.status.work : undefined;
  const live = running?.startedAt === target.startedAt ? running : undefined;
  // The turn as it last ran: shown until its reply (and kept steps) arrive.
  const [last, setLast] = useState(live);
  if (live && live !== last) setLast(live);
  const kept = useMemo<KeptTurn | null>(() => {
    if (target.kept) return target.kept;
    if (live || !agent) return null;
    const line = messages.find(
      (m) => m.work?.startedAt === target.startedAt && m.work.endedAt !== undefined
    );
    return line?.work
      ? { work: line.work, agent, messageId: line.id, ownerId: line.agentId }
      : null;
  }, [target, live, agent, messages]);
  const step = useLiveStep({
    agent: agent ?? undefined,
    work: live,
    activity: live ? plainActivity(stored?.status.activity) : null,
  });
  const said = useTurnChatter().live;

  const asideRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const { follow, isGliding } = useFollowBottom(scrollRef, contentRef, atBottom);
  const stepCount = live?.stepCount ?? 0;
  useLayoutEffect(() => {
    if (atBottom.current) follow(false);
  }, [stepCount, said.length, follow]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || isGliding()) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
  };
  // Opened by the user: focus is here, so Esc closes it and Tab starts at its
  // header. Opened by itself: focus stays where it was (the message box).
  const quiet = target.auto === true;
  useEffect(() => {
    atBottom.current = true;
    if (!quiet) asideRef.current?.focus();
  }, [target.agentId, target.startedAt, quiet]);

  const shown = kept?.work ?? last;
  // Held for the user's OK: nothing runs, and the last row says what it needs.
  const waiting = Boolean(live && stored?.status.state === 'waiting');
  const ended = endedWord(kept ? messages.find((m) => m.id === kept.messageId) : undefined);
  // The phone's five: Working, Waiting for you, Finished, Stopped, Didn't finish.
  const status = waiting
    ? 'Waiting for you'
    : live
      ? `Working · ${formatDuration(step.now - live.startedAt)}`
      : shown
        ? `${ended} · ${workSummary(shown).replace(/^Worked /, '')}`
        : ended;
  const name = agent?.name ?? 'Agent';
  const ask = needsOk && target.agentId === agent?.id ? needsOk : undefined;
  return (
    <aside
      ref={asideRef}
      className="agent-activity"
      aria-label={`What ${name} is doing`}
      tabIndex={-1}
      data-leaving={leaving || undefined}
      aria-hidden={leaving || undefined}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onExited?.();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <header className="agent-activity__head">
        {agent && (
          <AgentKey
            id={agent.id}
            name={agent.name}
            color={agent.color}
            state={waiting ? 'needsOk' : live && !step.quiet ? 'working' : 'idle'}
            size="sm"
          />
        )}
        <div className="agent-activity__title">
          <h3>{name}</h3>
          {/* The clock ticks every second: read when asked, never announced. */}
          <p aria-live="off">{status}</p>
        </div>
        {live && agent && <WorkMenu agent={agent} />}
        {live && onStop && (
          <Button tabIndex={0} variant="secondary" size="compact" onClick={onStop}>
            Stop
          </Button>
        )}
        <IconButton
          tabIndex={0}
          variant="ghost"
          size="compact"
          icon={<CloseIcon size={12} />}
          onClick={onClose}
          aria-label="Close"
          title="Close (Esc)"
        />
      </header>
      {/* Scrolls, so the keyboard must reach it: focusable, named, with a ring. */}
      <div
        className="agent-activity__scroll"
        ref={scrollRef}
        onScroll={onScroll}
        tabIndex={0}
        role="region"
        aria-label={live ? `${name}’s steps so far` : `What ${name} did`}
      >
        <div className="agent-activity__body agent-work" ref={contentRef}>
          {live && agent ? (
            live.stepCount === 0 && !step.current && said.length === 0 && !waiting ? (
              <p className="agent-work__files">No steps yet. They appear here as it works.</p>
            ) : (
              <StepList
                work={live}
                agent={agent}
                // Every step so far: no line beside the list is saying the newest.
                live={{ activity: null, current: step.current, waiting }}
                said={said}
                after={
                  waiting && (
                    <li className="agent-work__step" data-waiting>
                      <StepIcon kind="approval" waiting />
                      <span className="agent-work__label" title={ask?.line}>
                        {ask?.line ?? 'Waiting for your OK'}
                      </span>
                      {ask && (
                        <TextButton tabIndex={0} variant="strong" onClick={ask.onReview}>
                          Review
                        </TextButton>
                      )}
                    </li>
                  )
                }
              />
            )
          ) : kept ? (
            <FinishedSteps {...kept} />
          ) : shown && agent ? (
            <StepList work={shown} agent={agent} />
          ) : (
            <p className="agent-work__files">Its steps are no longer kept.</p>
          )}
        </div>
      </div>
    </aside>
  );
}
