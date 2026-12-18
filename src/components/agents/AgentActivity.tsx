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
 * It follows the bottom while the turn runs unless the reader scrolls up,
 * stays open when the turn ends (then shows the finished turn), and closes
 * on Esc. Nothing here is a new stream: the live turn is the agent's own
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
import { FinishedSteps, StepList, useHelper, useTurnChatter } from './AgentWork';
import { useFollowBottom } from './useAgentMotion';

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

/**
 * The panel's state for one chat. `resetKey` is the conversation shown: a
 * different one closes the panel. Closing puts focus back where it was.
 */
export function useActivityPanel(resetKey: string | null) {
  const [target, setTarget] = useState<ActivityTarget | null>(null);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setTarget(null);
  }
  const opener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    setTarget(null);
    if (opener.current?.isConnected) opener.current.focus();
    opener.current = null;
  }, []);
  const toggle = useCallback(
    (next: ActivityTarget) =>
      setTarget((now) => {
        if (showsTurn(now, next.agentId, next.startedAt)) return null;
        opener.current = document.activeElement as HTMLElement | null;
        return next;
      }),
    []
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
  onClose: () => void;
}

const STICK_PX = 24;

export function ActivityPanel({ target, messages, onStop, onClose }: ActivityPanelProps) {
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
  // Opened: focus is here, so Esc closes it and Tab starts at its header.
  useEffect(() => {
    atBottom.current = true;
    asideRef.current?.focus();
  }, [target.agentId, target.startedAt]);

  const shown = kept?.work ?? last;
  const status = live
    ? `Working · ${formatDuration(step.now - live.startedAt)}`
    : shown
      ? `Finished · ${workSummary(shown).replace(/^Worked /, '')}`
      : 'Finished';
  const name = agent?.name ?? 'Agent';
  return (
    <aside
      ref={asideRef}
      className="agent-activity"
      aria-label={`What ${name} is doing`}
      tabIndex={-1}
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
            state={live && !step.quiet ? 'working' : 'idle'}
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
      <div className="agent-activity__scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="agent-activity__body agent-work" ref={contentRef}>
          {live && agent ? (
            live.stepCount === 0 && !step.current && said.length === 0 ? (
              <p className="agent-work__files">No steps yet. They appear here as it works.</p>
            ) : (
              <StepList
                work={live}
                agent={agent}
                // Every step so far: no line beside the list is saying the newest.
                live={{ activity: null, current: step.current }}
                said={said}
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
