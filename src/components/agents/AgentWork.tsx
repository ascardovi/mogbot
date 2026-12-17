/**
 * What a turn did, under the message it ended on: one quiet folded line
 * ("Worked 6 min · 23 steps · edited 2 files") that opens into the steps in
 * order, each with its time into the turn and any screenshot it produced.
 * While the agent works the working line itself is the toggle ("Running the
 * tests · 5 steps · 6:02", `WorkingIndicator`), and the same list opens under
 * it, ending on the step it's on now with its live timer and output.
 * A step the user declined, or that failed, says so in words and is drawn
 * quieter (`data-outcome`).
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
  useId,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  AgentsIcon,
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
import type { Agent, AgentMessage, LiveCall, TurnWork, WorkStep } from '../../lib/agents';
import { Prose } from './AgentProse';
import {
  earlierSteps,
  liveSteps,
  rememberLiveOpen,
  stepOffset,
  wasOpenLive,
  workSummary,
} from '../../lib/agentWork';
import { MessageAttachments } from './AgentAttachments';
import { StepOutput } from './AgentLiveStep';
import { BrowserStill } from './AgentBrowserLive';
import { stepLine } from '../../../packages/companion-protocol/src/work';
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

/** A kind a newer Mac sent that this build doesn't know reads as a tool. */
export function StepIcon({ kind }: { kind: string }) {
  const Icon = STEP_ICON[kind] ?? PuzzleIcon;
  return (
    <span className="agent-work__icon" aria-hidden>
      <Icon size={12} />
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

/** Opens the helper's chat, with its steps open when it is still working. */
function useOpenHelper() {
  const { openAgent } = useTurnChatter();
  if (!openAgent) return null;
  return (helper: Agent) => {
    const work = helperWork(helper);
    if (work) rememberLiveOpen(helper.id, work.startedAt, true);
    openAgent(helper.id);
  };
}

/** A step that asked a teammate: its words open that teammate's chat. */
function AskedLabel({ line, agentId }: { line: string; agentId: string }) {
  const helper = useHelper(agentId);
  const open = useOpenHelper();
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
      onClick={() => open(helper)}
    >
      {line}
    </TextButton>
  );
}

/** Under the call waiting on a teammate: the teammate's own steps so far, live. */
function HelperSteps({ agentId }: { agentId: string }) {
  const helper = useHelper(agentId);
  const work = helperWork(helper);
  if (!helper || !work) return null;
  const call = work.current;
  return (
    <div className="agent-work__nested">
      <StepList
        work={work}
        agent={helper}
        live={{
          activity: null,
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
        <Prose text={line.text} />
      </div>
      <time className="agent-work__time" dateTime={new Date(line.ts).toISOString()}>
        {stepOffset({ at: line.ts, kind: 'note', label: '' }, startedAt)}
      </time>
    </li>
  );
}

/** Steps and said lines, oldest first; a line said at a step's moment comes before it. */
function interleave(steps: WorkStep[], said: AgentMessage[]) {
  const rows: ({ step: WorkStep; i: number } | { line: AgentMessage })[] = [];
  let j = 0;
  steps.forEach((step, i) => {
    while (j < said.length && said[j].ts <= step.at) rows.push({ line: said[j++] });
    rows.push({ step, i });
  });
  while (j < said.length) rows.push({ line: said[j++] });
  return rows;
}

function StepRow({
  step,
  startedAt,
  agent,
  exact,
}: {
  step: WorkStep;
  startedAt: number;
  agent: Agent;
  /** A finished turn's step whose exact command is kept: where to read it. */
  exact?: ExactRef;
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
      <StepIcon kind={step.kind} />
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

function CurrentRow({ current }: { current: CurrentStep }) {
  const { call, elapsed, details } = current;
  return (
    <li className="agent-work__step" data-kind={call.kind} data-current>
      <StepIcon kind={call.kind} />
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

interface StepListProps {
  work: TurnWork;
  agent: Agent;
  /** While it works: what the working line says (`liveSteps`), and the step it's on. */
  live?: { activity: string | null | undefined; current?: CurrentStep | null };
  /** A finished turn: the line it's kept under, for each step's exact command. */
  kept?: { agentId: string; messageId: string };
  /** A finished turn's footer, after the files: "What it was told". */
  foot?: ReactNode;
  /** What it said on the way, placed among the steps by time. */
  said?: AgentMessage[];
}

/** The steps, oldest first, and the files the turn edited. */
function StepList({ work, agent, live, kept, foot, said = [] }: StepListProps) {
  const steps = live
    ? live.current
      ? withoutCall(work.steps, live.current.call)
      : liveSteps(work, live.activity)
    : work.steps;
  const earlier = earlierSteps(work);
  const files = work.files ?? [];
  const more = work.fileCount - files.length;
  return (
    <>
      <ol className="agent-work__steps">
        {earlier > 0 && (
          <li className="agent-work__step agent-work__step--earlier">
            {earlier === 1 ? '1 earlier step' : `${earlier} earlier steps`}
          </li>
        )}
        {interleave(steps, said).map((row) =>
          'line' in row ? (
            <SaidRow key={row.line.id} line={row.line} startedAt={work.startedAt} />
          ) : (
            <StepRow
              key={`${row.step.at}-${row.i}`}
              step={row.step}
              startedAt={work.startedAt}
              agent={agent}
              exact={kept && !live ? { ...kept, index: stepIndex(work, row.i) } : undefined}
            />
          )
        )}
        {live?.current && <CurrentRow current={live.current} />}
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

/** The chevron and its words; the same control folded and open. */
function Toggle({
  open,
  label,
  controls,
  onToggle,
}: {
  open: boolean;
  label: string;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <TextButton
      tabIndex={0}
      className="agent-work__toggle agent-work__head-toggle"
      aria-expanded={open}
      aria-controls={controls}
      data-open={open || undefined}
      leftIcon={<ChevronRightIcon size={12} />}
      onClick={onToggle}
    >
      <span className="agent-work__head-label">{label}</span>
    </TextButton>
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
function FinishedSteps({ work, agent, messageId, ownerId }: WorkTimelineProps) {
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
 * Under a finished turn's last message: folded unless it was open live. Its
 * steps are read the first time it opens when the page left them out.
 */
export const WorkTimeline = memo(function WorkTimeline({
  work,
  agent,
  messageId,
  ownerId,
}: WorkTimelineProps) {
  const [open, setOpen] = useState(() => wasOpenLive(agent.id, work.startedAt));
  // Mounted from the first open on, so closing animates rather than blanking.
  const [ever, setEver] = useState(open);
  const id = useId();
  if (work.stepCount === 0) return null;
  return (
    <div className="agent-work" data-open={open || undefined}>
      <div className="agent-work__head">
        <Toggle
          open={open}
          label={workSummary(work)}
          controls={id}
          onToggle={() => {
            setEver(true);
            setOpen((o) => !o);
          }}
        />
        <RanOn work={work} />
      </div>
      <div className="agent-work__body" id={id} aria-hidden={!open}>
        <div className="agent-work__inner">
          {(open || ever) && (
            <FinishedSteps work={work} agent={agent} messageId={messageId} ownerId={ownerId} />
          )}
        </div>
      </div>
    </div>
  );
});

interface LiveWorkProps {
  work: TurnWork | undefined;
  agent: Agent | undefined;
  /** What the working line says now. */
  activity: string | null | undefined;
  /** The working line collapsing at the turn's end: nothing opens now. */
  leaving?: boolean;
  /** The step it's on, last in the list (`useLiveStep`). */
  current?: CurrentStep | null;
}

/**
 * The working line is the toggle: whether it's open, how to open it, and the
 * steps so far, which open under it in the column the finished timeline uses.
 */
export function useLiveWork({ work, agent, activity, leaving, current }: LiveWorkProps) {
  const [openAt, setOpenAt] = useState<number | null>(() =>
    work && agent && wasOpenLive(agent.id, work.startedAt) ? work.startedAt : null
  );
  const [ever, setEver] = useState(openAt !== null);
  const id = useId();
  const said = useTurnChatter().live;
  // A new turn starts folded, whatever the last one did.
  const open = Boolean(work && openAt === work.startedAt && !leaving);
  if (!work || !agent || work.stepCount === 0) {
    return { toggle: null, list: null, open: false, controls: id };
  }
  const toggle = () => {
    const next = !open;
    setEver(true);
    setOpenAt(next ? work.startedAt : null);
    rememberLiveOpen(agent.id, work.startedAt, next);
  };
  const list = (
    <div className="agent-work agent-work--live" data-open={open || undefined}>
      <div className="agent-work__body" id={id} aria-hidden={!open}>
        <div className="agent-work__inner">
          {(open || ever) && (
            <StepList
              work={work}
              agent={agent}
              live={{ activity, current: current ?? null }}
              said={said}
            />
          )}
        </div>
      </div>
    </div>
  );
  return { toggle, list, open, controls: id };
}
