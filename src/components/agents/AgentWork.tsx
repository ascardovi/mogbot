/**
 * What a turn did: one quiet line under the message it ended on ("Worked
 * 6 min · 23 steps · edited 2 files") that opens the activity panel beside
 * the chat (`AgentActivity`) on that turn, and the step list the panel draws:
 * the steps in order, each with its time into the turn and any screenshot it
 * produced, ending while it works on the step it's on now with its live
 * timer and output. A step the user declined, or that failed, says so in
 * words and is drawn quieter (`data-outcome`).
 *
 * Everything shown is what the backend recorded from the engine's own output
 * (`agents::work`); a turn with no steps has no line at all.
 *
 * @module components/agents/AgentWork
 */

import {
  createContext,
  memo,
  useContext,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  AgentsIcon,
  WarningIcon,
  CameraIcon,
  ChevronRightIcon,
  CommentIcon,
  FileTextIcon,
  FolderIcon,
  GlobeIcon,
  ListIcon,
  PencilIcon,
  PuzzleIcon,
  SearchIcon,
  ShieldCheckIcon,
  TerminalIcon,
} from '@/components/icons';
import { TextButton } from '../primitives/TextButton';
import { AgentKey } from './AgentKey';
import type { Agent, AgentMessage, LiveCall, TurnWork, WorkStep } from '../../lib/agents';
import { Prose } from './AgentProse';
import { earlierSteps, liveSteps, stepOffset, workSummary } from '../../lib/agentWork';
import { showsTurn, useActivity } from './AgentActivity';
import { MessageAttachments } from './AgentAttachments';
import { StepOutput } from './AgentLiveStep';
import { BrowserStill } from './AgentBrowserLive';
import { formatDuration, stepLine } from '../../../packages/companion-protocol/src/work';
import { withSaid } from '../../../packages/companion-protocol/src/turnLines';
import { useNow } from '../../hooks/useNow';
import { useAgentsSelector } from '../../lib/agentsStore';
import { useTurnSteps } from '../../lib/turnSteps';
import { stepIndex } from '../../lib/agentDesk';
import {
  BriefingLink,
  ExactBody,
  ExactToggle,
  RanOn,
  useExact,
  type ExactRef,
} from './AgentWorkDetail';

type IconComponent = ComponentType<{ size?: number }>;

const STEP_ICON: Record<string, IconComponent> = {
  read: FileTextIcon,
  edit: PencilIcon,
  search: SearchIcon,
  web: GlobeIcon,
  command: TerminalIcon,
  message: CommentIcon,
  note: CommentIcon,
  approval: ShieldCheckIcon,
  screenshot: CameraIcon,
  plan: ListIcon,
  delegate: AgentsIcon,
  project: FolderIcon,
  tool: PuzzleIcon,
};

interface StepIconProps {
  kind: string;
  /** It failed: a mark as well as a hue. */
  failed?: boolean;
  /** Its call is running now: a dot in the running hue. */
  running?: boolean;
  /** It is what the turn waits on the user for: a dot in the warning hue. */
  waiting?: boolean;
  /** A step that asked a teammate: that teammate's key. */
  agentId?: string;
}

/**
 * The icon column: what kind of step it is; whose it went to when it asked a
 * teammate; a dot on the one running now; a warning on one that failed.
 * A kind a newer Mac sent that this build doesn't know reads as a tool.
 */
export function StepIcon({ kind, failed, running, waiting, agentId }: StepIconProps) {
  const helper = useHelper(agentId);
  const Icon = failed ? WarningIcon : (STEP_ICON[kind] ?? PuzzleIcon);
  return (
    <span className="agent-work__icon" data-failed={failed || undefined} aria-hidden>
      {running || waiting ? (
        <span className="agent-work__dot" data-waiting={waiting || undefined} />
      ) : helper && !failed ? (
        <AgentKey id={helper.id} name={helper.name} color={helper.color} state="idle" size="xs" />
      ) : (
        <Icon size={12} />
      )}
    </span>
  );
}

/**
 * What the agent said on the way through a turn (`turnChatter`), out of the
 * chat and in its steps: a finished turn's by the line its timeline is under,
 * the running turn's in `live`.
 */
export interface TurnChatterLines {
  byAnchor: Map<string, AgentMessage[]>;
  live: AgentMessage[];
  /** Opens another agent's chat (a teammate it asked). */
  openAgent?: (agentId: string) => void;
}

const NO_CHATTER: TurnChatterLines = { byAnchor: new Map(), live: [] };
export const TurnChatterContext = createContext<TurnChatterLines>(NO_CHATTER);
export const useTurnChatter = () => useContext(TurnChatterContext);

/**
 * The teammate a `message_agent` call asked (`agentId` on the call or its
 * step), from the store: its own turn's state is the helper's live work.
 */
export function useHelper(agentId: string | undefined): Agent | null {
  return useAgentsSelector((s) =>
    agentId ? (s.agents.find((a) => a.id === agentId) ?? null) : null
  );
}

/** The helper is on it now: its own running turn. */
export const helperWork = (helper: Agent | null): TurnWork | null =>
  helper && helper.status.state !== 'idle' ? (helper.status.work ?? null) : null;

/** A step that asked a teammate: its words open that teammate's chat. */
function AskedLabel({ line, agentId }: { line: string; agentId: string }) {
  const helper = useHelper(agentId);
  const open = useTurnChatter().openAgent;
  if (!helper || !open) {
    return (
      <span className="agent-work__label" title={line}>
        {line}
      </span>
    );
  }
  return (
    <TextButton
      tabIndex={0}
      className="agent-work__label agent-work__asked"
      title={`Open ${helper.name}’s chat`}
      onClick={() => open(helper.id)}
    >
      {line}
    </TextButton>
  );
}

/** Under the step that asked a teammate: the teammate's own steps so far, live. */
function HelperSteps({ agentId }: { agentId: string }) {
  const helper = useHelper(agentId);
  const work = helperWork(helper);
  const now = useNow(Boolean(work));
  if (!helper || !work) return null;
  const call = work.current;
  const waiting = helper.status.state === 'waiting';
  return (
    <div className="agent-work__nested">
      {/* Whose steps these are: its key, its name, and that it is on it now. */}
      <p className="agent-work__who">
        <AgentKey
          id={helper.id}
          name={helper.name}
          color={helper.color}
          state={waiting ? 'needsOk' : 'working'}
          size="xs"
        />
        <span className="agent-work__who-name">{helper.name}</span>
        <span className="agent-work__who-status">
          {waiting ? 'Waiting for you' : `Working · ${formatDuration(now - work.startedAt)}`}
        </span>
      </p>
      <StepList
        work={work}
        agent={helper}
        live={{
          activity: null,
          waiting,
          current: call
            ? {
                call,
                elapsed: stepOffset({ ...call, at: call.startedAt }, work.startedAt),
                details: null,
              }
            : null,
        }}
      />
    </div>
  );
}

/** Its own words, in full, at their place among the steps. */
function SaidRow({ line, startedAt }: { line: AgentMessage; startedAt: number }) {
  return (
    <li className="agent-work__step agent-work__step--said" data-kind="said">
      <StepIcon kind="note" />
      <div className="agent-work__said">
        {/* A message it sent a teammate mid-turn (`turnPeerLines`): whose it was for. */}
        {line.kind === 'sent_to_agent' && line.peer && (
          <span className="agent-work__said-to">To {line.peer.name}</span>
        )}
        <Prose text={line.text} />
      </div>
      <time className="agent-work__time" dateTime={new Date(line.ts).toISOString()}>
        {stepOffset({ at: line.ts, kind: 'note', label: '' }, startedAt)}
      </time>
    </li>
  );
}

/**
 * The teammates a turn asked whose own turns are running now, each under the
 * newest step that asked it (the phone's `helperGroups`): where its steps go.
 * `current` is the one the call in flight waits on, grouped under that row.
 */
function useHelperGroups(steps: WorkStep[], live: boolean, current?: string): Set<number> {
  const running = useAgentsSelector((s) =>
    live
      ? s.agents
          .filter((a) => helperWork(a))
          .map((a) => a.id)
          .join(' ')
      : ''
  );
  const out = new Set<number>();
  if (!running) return out;
  const ids = new Set(running.split(' '));
  const seen = new Set<string>(current ? [current] : []);
  for (let i = steps.length - 1; i >= 0; i--) {
    const id = steps[i].agentId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (ids.has(id)) out.add(i);
  }
  return out;
}

function StepRow({
  step,
  startedAt,
  agent,
  exact,
  helping,
}: {
  step: WorkStep;
  startedAt: number;
  agent: Agent;
  /** A finished turn's step whose exact command is kept: where to read it. */
  exact?: ExactRef;
  /** The teammate it asked is still on it: that teammate's steps go under it. */
  helping?: boolean;
}) {
  // "Ran the Cypress tests · 6m 12s · 42 passed, 3 failed": its time and
  // counts only where the Mac recorded them.
  const line = stepLine(step);
  return (
    <li
      className="agent-work__step"
      data-kind={step.kind}
      data-outcome={step.outcome}
      data-detail={line !== step.label || undefined}
    >
      <StepIcon kind={step.kind} failed={step.outcome === 'failed'} agentId={step.agentId} />
      {step.hasExact && exact ? (
        <ExactStepParts
          at={exact}
          line={line}
          command={step.kind === 'command'}
          time={<StepTime step={step} startedAt={startedAt} />}
        />
      ) : (
        <>
          {step.agentId ? (
            <AskedLabel line={line} agentId={step.agentId} />
          ) : (
            <span className="agent-work__label" title={line}>
              {line}
            </span>
          )}
          <StepTime step={step} startedAt={startedAt} />
        </>
      )}
      {step.image && (
        <div className="agent-work__shot">
          <MessageAttachments agent={agent} attachments={[step.image]} side="agent" />
        </div>
      )}
      {step.output && step.output.length > 0 && (
        <div className="agent-work__output">
          <StepOutput step={step} />
        </div>
      )}
      {helping && step.agentId && <HelperSteps agentId={step.agentId} />}
    </li>
  );
}

function StepTime({ step, startedAt }: { step: WorkStep; startedAt: number }) {
  return (
    <time className="agent-work__time" dateTime={new Date(step.at).toISOString()}>
      {stepOffset(step, startedAt)}
    </time>
  );
}

/** A kept step: its words are the toggle, its time beside them, the command under both. */
function ExactStepParts({
  at,
  line,
  command,
  time,
}: {
  at: ExactRef;
  line: string;
  command: boolean;
  time: ReactNode;
}) {
  const exact = useExact(at);
  return (
    <>
      <ExactToggle exact={exact} line={line} command={command} />
      {time}
      <ExactBody exact={exact} />
    </>
  );
}

/** The step it's on now, while its call runs: present tense, live timer, its output under it. */
export interface CurrentStep {
  call: LiveCall;
  /** "5:32" since the call started. */
  elapsed: string;
  /** Under its words: when it last showed life, "Show output". */
  details: ReactNode;
}

function CurrentRow({ current, waiting }: { current: CurrentStep; waiting?: boolean }) {
  const { call, elapsed, details } = current;
  return (
    <li className="agent-work__step" data-kind={call.kind} data-current aria-current="step">
      {/* Running: the dot. Held for the user's OK: its own icon, and the row under it says so. */}
      <StepIcon kind={call.kind} running={!waiting} />
      {call.agentId ? (
        <AskedLabel line={call.label} agentId={call.agentId} />
      ) : (
        <span className="agent-work__label" title={call.label}>
          {call.label}
        </span>
      )}
      <time className="agent-work__time">{elapsed}</time>
      {details && <div className="agent-work__output">{details}</div>}
      {call.agentId && <HelperSteps agentId={call.agentId} />}
    </li>
  );
}

/** The running call's own step is drawn as the current row, not twice (same start, `agents::work`). */
function withoutCall(steps: WorkStep[], call: LiveCall): WorkStep[] {
  const last = steps[steps.length - 1];
  return last && last.at === call.startedAt ? steps.slice(0, -1) : steps;
}

/** Past this many rows a finished turn shows its last `FOLD_TO`, the rest folded. */
export const FOLD_FROM = 60;
export const FOLD_TO = 40;

interface StepListProps {
  work: TurnWork;
  agent: Agent;
  /** While it works: what the working line says (`liveSteps`), and the step it's on. */
  live?: {
    activity: string | null | undefined;
    current?: CurrentStep | null;
    /** It is held for the user's OK: nothing is running. */
    waiting?: boolean;
  };
  /** A last row after the steps (what it is waiting on). */
  after?: ReactNode;
  /** A finished turn: the line it's kept under, for each step's exact command. */
  kept?: { agentId: string; messageId: string };
  /** A finished turn's footer, after the files: "What it was told". */
  foot?: ReactNode;
  /** What it said on the way, placed among the steps by time. */
  said?: AgentMessage[];
}

/** The steps, oldest first, and the files the turn edited. */
export function StepList({ work, agent, live, kept, foot, said = [], after }: StepListProps) {
  const steps = live
    ? live.current
      ? withoutCall(work.steps, live.current.call)
      : liveSteps(work, live.activity)
    : work.steps;
  const earlier = earlierSteps(work);
  const files = work.files ?? [];
  const more = work.fileCount - files.length;
  // A long finished turn opens on its last rows; the rest are one click away.
  const rows = withSaid(steps, said);
  const helping = useHelperGroups(steps, Boolean(live), live?.current?.call.agentId);
  const [unfolded, setUnfolded] = useState(false);
  const folded = !live && !unfolded && rows.length > FOLD_FROM ? rows.length - FOLD_TO : 0;
  return (
    <>
      <ol className="agent-work__steps">
        {earlier > 0 && (
          <li className="agent-work__step agent-work__step--earlier">
            {earlier === 1 ? '1 earlier step' : `${earlier} earlier steps`}
          </li>
        )}
        {folded > 0 && (
          <li className="agent-work__step agent-work__step--earlier">
            <TextButton tabIndex={0} onClick={() => setUnfolded(true)}>
              Show {folded} earlier steps
            </TextButton>
          </li>
        )}
        {rows
          .slice(folded)
          .map((row) =>
            'line' in row ? (
              <SaidRow key={row.line.id} line={row.line} startedAt={work.startedAt} />
            ) : (
              <StepRow
                key={`${row.step.at}-${row.index}`}
                step={row.step}
                startedAt={work.startedAt}
                agent={agent}
                exact={kept && !live ? { ...kept, index: stepIndex(work, row.index) } : undefined}
                helping={helping.has(row.index)}
              />
            )
          )}
        {live?.current && <CurrentRow current={live.current} waiting={live.waiting} />}
        {after}
      </ol>
      {!live && (files.length > 0 || foot) && (
        // Under a hairline, in the footer's ink: about the turn, not more steps.
        <div className="agent-work__foot">
          {files.length > 0 && (
            <p className="agent-work__files">
              <span className="agent-work__files-label">Edited</span> {files.join(', ')}
              {more > 0 && ` and ${more} more`}
            </p>
          )}
          {foot}
        </div>
      )}
    </>
  );
}

interface WorkTimelineProps {
  work: TurnWork;
  agent: Agent;
  /** The line it's kept under, and whose chat log that is: where its steps are read from. */
  messageId: string;
  ownerId: string;
}

/** The steps once read (`useTurnSteps`), or a line saying where they are. */
export function FinishedSteps({ work, agent, messageId, ownerId }: WorkTimelineProps) {
  const steps = useTurnSteps(ownerId, messageId, work, true);
  const said = useTurnChatter().byAnchor.get(messageId);
  switch (steps.state) {
    case 'ready':
      return (
        <>
          <BrowserStill agent={agent} work={steps.work} />
          <StepList
            work={steps.work}
            agent={agent}
            kept={{ agentId: ownerId, messageId }}
            said={said}
            foot={<BriefingLink agentId={ownerId} messageId={messageId} />}
          />
        </>
      );
    case 'reading':
      return (
        <p className="agent-work__files" role="status">
          Reading the steps…
        </p>
      );
    case 'gone':
      return <p className="agent-work__files">Its steps are no longer kept.</p>;
    case 'failed':
      return (
        <p className="agent-work__files" role="alert">
          Couldn’t read the steps.{' '}
          <TextButton tabIndex={0} onClick={steps.retry}>
            Try again
          </TextButton>
        </p>
      );
  }
}

/**
 * Under a finished turn's last message: "Worked 6 min · 23 steps", which
 * opens the activity panel on that turn (and closes it again). Where no
 * panel can open, it is the same words and no button.
 */
export const WorkTimeline = memo(function WorkTimeline({
  work,
  agent,
  messageId,
  ownerId,
}: WorkTimelineProps) {
  const activity = useActivity();
  if (work.stepCount === 0) return null;
  const open = showsTurn(activity?.target ?? null, agent.id, work.startedAt);
  const label = <span className="agent-work__head-label">{workSummary(work)}</span>;
  return (
    <div className="agent-work" data-open={open || undefined}>
      <div className="agent-work__head">
        {activity ? (
          <TextButton
            tabIndex={0}
            className="agent-work__toggle agent-work__head-toggle"
            aria-expanded={open}
            data-open={open || undefined}
            title="Show what it did"
            leftIcon={<ChevronRightIcon size={12} />}
            onClick={() =>
              activity.toggle({
                agentId: agent.id,
                startedAt: work.startedAt,
                kept: { work, agent, messageId, ownerId },
              })
            }
          >
            {label}
          </TextButton>
        ) : (
          <span className="agent-work__toggle agent-work__head-toggle">{label}</span>
        )}
        <RanOn work={work} />
      </div>
    </div>
  );
});
