/**
 * What a turn did, in one place (the desk's `AgentWork.tsx` and
 * `AgentActivity.tsx`): while an agent works, one row above the composer
 * says what it's doing now (`LiveStep`); under a finished turn's reply, one
 * quiet line says how long it worked (`WorkLine`). Both open the same sheet
 * (`app/activity.tsx`), which draws the turn with `TurnSteps`: its steps
 * oldest first, what it said on the way at its moment, a teammate's steps
 * under that teammate's key and name, and last the step it's on now.
 * Nothing unfolds inside the chat. Only what the Mac recorded.
 */

import type {
  Agent,
  AgentMessage,
  LiveCall,
  TurnWork,
  WorkStep,
} from '@shipstudio/companion-protocol';
import {
  formatDuration,
  formatElapsed,
  lifeLine,
  offersStopStep,
  outputNote,
  quietLine,
  slowHint,
  stepLine,
  withSaid,
} from '@shipstudio/companion-protocol';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { plainText } from '../lib/actions';
import {
  activityRoute,
  foldSteps,
  helperGroups,
  liveRowWords,
  runningWork,
  useActivityChat,
} from '../lib/activity';
import { makeStyles, useColors } from '../lib/appearance';
import { useComputer } from '../lib/computer';
import { haptic } from '../lib/haptics';
import { call, describeError, stop } from '../lib/session';
import { useApp, useServed } from '../lib/store';
import { useTurnSteps } from '../lib/turnSteps';
import { fonts, iconSize, keySize, radius, space, PRESSED } from '../lib/theme';
import { useClock } from '../lib/useClock';
import {
  earlierSteps,
  liveCallShown,
  stepOffset,
  stepOffsetSpoken,
  stepSymbol,
  workSummary,
} from '../lib/work';
import { AgentKey } from './AgentKey';
import { Attachments } from './attachments';
import { Shimmer } from './Shimmer';
import { Dot, Icon, T } from './ui';

/** The steps' icon column: the small key's width, with room for its edge. */
const LEAD = keySize.sm + space.xs;
/** A comfortable touch target. */
const TARGET = 44;
const NO_AGENTS: readonly Agent[] = [];
const useAgents = () => useApp((s) => s.overview?.agents ?? NO_AGENTS);

/** A small toggle in words, inside a step: "Show output". */
function Toggle({
  open,
  label,
  hint,
  onPress,
}: {
  open: boolean;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      // A caption line is 16pt tall: the slop makes it a 44pt target.
      hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [styles.toggle, pressed && PRESSED]}
    >
      <Icon
        name={open ? 'chevron.down' : 'chevron.right'}
        size={iconSize.inline}
        color={colors.textMuted}
      />
      <T variant="caption" color={colors.textMuted} style={styles.count}>
        {label}
      </T>
    </Pressable>
  );
}

/** One row of the list: the icon column, the words, the time at the right edge. */
function Line({
  lead,
  time,
  spoken,
  children,
  testID,
}: {
  lead: ReactNode;
  time?: string;
  spoken: string;
  children: ReactNode;
  testID?: string;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    // One stop for VoiceOver: what it did and when, not a glyph, a label and four digits.
    <View style={styles.step} accessible accessibilityLabel={spoken} testID={testID}>
      <View style={styles.icon}>{lead}</View>
      <View style={styles.label}>{children}</View>
      {!!time && (
        <T variant="caption" color={colors.textMuted} style={[styles.count, styles.time]}>
          {time}
        </T>
      )}
    </View>
  );
}

function StepRow({
  step,
  startedAt,
  agentId,
  asked,
  onError,
}: {
  step: WorkStep;
  startedAt: number;
  agentId: string;
  /** The teammate this step asked: its key leads the row. */
  asked?: Agent;
  onError: (text: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  // "Ran the Cypress tests · 6m 12s · 42 passed, 3 failed": how long, and what it came to.
  const line = stepLine(step);
  const [showOutput, setShowOutput] = useState(false);
  // Failed or declined: said by an icon as well as the words, never by colour alone.
  const failed = step.outcome === 'failed';
  const declined = step.outcome === 'declined';
  const lead = failed ? (
    <Icon name="exclamationmark.triangle" size={iconSize.inline} color={colors.accentError} />
  ) : declined ? (
    <Icon name="xmark.circle.fill" size={iconSize.inline} color={colors.textMuted} />
  ) : asked ? (
    <AgentKey id={asked.id} name={asked.name} color={asked.color} size={keySize.xs} />
  ) : (
    <Icon name={stepSymbol(step.kind)} size={iconSize.inline} color={colors.textMuted} />
  );
  const outcome = failed ? 'Failed. ' : declined ? 'Declined. ' : '';
  return (
    <View style={styles.stepBlock} testID={`work-step-${step.kind}`}>
      <Line
        lead={lead}
        time={stepOffset(step, startedAt)}
        spoken={`${outcome}${line}, ${stepOffsetSpoken(step, startedAt)}`}
      >
        <T
          variant="small"
          color={declined ? colors.textMuted : colors.textSecondary}
          numberOfLines={2}
          style={step.kind === 'note' && styles.note}
        >
          {line}
        </T>
      </Line>
      {!!step.output?.length && (
        <View style={styles.indent}>
          <Toggle
            open={showOutput}
            label={showOutput ? 'Hide output' : 'Show output'}
            hint={showOutput ? 'Hides what it printed' : 'Shows the last lines it printed'}
            onPress={() => setShowOutput((o) => !o)}
          />
          {showOutput && <Output lines={step.output} />}
        </View>
      )}
      {step.image && (
        <View style={styles.indent}>
          <Attachments agentId={agentId} attachments={[step.image]} onError={onError} />
        </View>
      )}
    </View>
  );
}

/** Its own words on the way, in full, at their moment: the agent's voice, led by its key. */
function SaidRow({
  line,
  agent,
  startedAt,
}: {
  line: AgentMessage;
  agent: Agent;
  startedAt: number;
}) {
  const colors = useColors();
  const styles = useStyles();
  const to = line.kind === 'sent_to_agent' && line.peer ? `To ${line.peer.name}` : null;
  const words = plainText(line.text).trim();
  const at = { at: line.ts, kind: 'note', label: '' } as WorkStep;
  return (
    <View style={styles.stepBlock} testID="work-said">
      <Line
        lead={<AgentKey id={agent.id} name={agent.name} color={agent.color} size={keySize.xs} />}
        time={stepOffset(at, startedAt)}
        spoken={`${agent.name} ${to ? `said to ${line.peer?.name}` : 'said'}: ${words}, ${stepOffsetSpoken(at, startedAt)}`}
      >
        {to && (
          <T variant="caption" color={colors.textMuted}>
            {to}
          </T>
        )}
        <T variant="small" color={colors.textPrimary}>
          {words}
        </T>
      </Line>
    </View>
  );
}

/** A teammate's own turn, under the step that asked it: its key and name, then its steps. */
function HelperGroup({ helper, onError }: { helper: Agent; onError: (text: string) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const work = runningWork(helper);
  const now = useClock(!!work);
  if (!work) return null;
  const status = `Working · ${formatDuration(now - work.startedAt)}`;
  return (
    <View style={styles.group} testID={`work-helper-${helper.id}`}>
      <View
        style={styles.groupHead}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${helper.name}, ${status}`}
      >
        <AgentKey
          id={helper.id}
          name={helper.name}
          color={helper.color}
          size={keySize.xs}
          state={quietLine(work, now) ? 'idle' : 'working'}
        />
        <T variant="caption" color={colors.textPrimary} numberOfLines={1} style={styles.groupName}>
          {helper.name}
        </T>
        <T variant="caption" color={colors.textMuted} numberOfLines={1} style={styles.count}>
          {status}
        </T>
      </View>
      <TurnSteps agent={helper} work={work} live nested onError={onError} />
    </View>
  );
}

/**
 * A turn's steps, oldest first. `live`: the turn is running, so the list
 * ends on the step it's on now. `said`: what it said on the way and sent
 * teammates, placed by time. A long list shows its newest steps, the rest
 * behind "Show N earlier steps".
 */
export function TurnSteps({
  agent,
  work,
  live = false,
  said = [],
  nested = false,
  waiting,
  onError,
}: {
  agent: Agent;
  work: TurnWork;
  live?: boolean;
  said?: AgentMessage[];
  /** A teammate's list inside another's: no further nesting. */
  nested?: boolean;
  /** It is waiting on the user: the list ends on that, with Review. */
  waiting?: ReactNode;
  onError: (text: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const agents = useAgents();
  const [all, setAll] = useState(false);
  const current = live ? work.current : undefined;
  const now = useClock(!!current);
  // The call in flight is the last row, not also a step (same start, `agents::work`).
  const newest = work.steps[work.steps.length - 1];
  const steps =
    current && newest && newest.at === current.startedAt ? work.steps.slice(0, -1) : work.steps;
  const groups = live && !nested ? helperGroups(steps, agents, current?.agentId) : null;
  const rows = withSaid(steps, said);
  const { shown, folded } = foldSteps(rows, all);
  // Not kept by the Mac: said, never offered.
  const earlier = earlierSteps(work);
  const names = live ? [] : (work.files ?? []);
  const helper = current?.agentId ? agents.find((a) => a.id === current.agentId) : undefined;
  const empty = rows.length === 0 && !current && !waiting && earlier === 0;
  return (
    <View style={styles.steps}>
      {empty && (
        <T variant="small" color={colors.textMuted}>
          {live ? 'No steps yet. They appear here as it works.' : 'No steps were recorded.'}
        </T>
      )}
      {earlier > 0 && (
        <T variant="caption" color={colors.textMuted} style={styles.indent}>
          {earlier === 1 ? '1 earlier step' : `${earlier} earlier steps`}
        </T>
      )}
      {folded > 0 && (
        <Pressable
          onPress={() => {
            haptic.select();
            setAll(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Show ${folded} earlier ${folded === 1 ? 'step' : 'steps'}`}
          style={({ pressed }) => [styles.more, pressed && PRESSED]}
        >
          <View style={styles.icon}>
            <Icon name="chevron.up" size={iconSize.inline} color={colors.textMuted} />
          </View>
          <T variant="small" color={colors.textSecondary}>
            Show {folded} earlier {folded === 1 ? 'step' : 'steps'}
          </T>
        </Pressable>
      )}
      {shown.map((row) =>
        'line' in row ? (
          <SaidRow key={row.line.id} line={row.line} agent={agent} startedAt={work.startedAt} />
        ) : (
          // Its place in the whole turn (the Mac's own count), not in the kept
          // window: an open output stays with its step as older ones fall out.
          <View key={`step-${work.startedAt}-${earlier + row.index}`} style={styles.stepBlock}>
            <StepRow
              step={row.step}
              startedAt={work.startedAt}
              agentId={agent.id}
              asked={row.step.agentId ? agents.find((a) => a.id === row.step.agentId) : undefined}
              onError={onError}
            />
            {groups?.has(row.index) && (
              <HelperGroup helper={groups.get(row.index)!} onError={onError} />
            )}
          </View>
        )
      )}
      {current && (
        <View style={styles.stepBlock}>
          <CurrentStep
            agentId={agent.id}
            work={work}
            call={current}
            now={now}
            asked={helper}
            actions={!nested}
          />
          {!nested && helper && <HelperGroup helper={helper} onError={onError} />}
        </View>
      )}
      {waiting}
      {names.length > 0 && (
        <T variant="caption" color={colors.textMuted} style={[styles.indent, styles.files]}>
          Edited {names.join(', ')}
          {work.fileCount > names.length ? ` and ${work.fileCount - names.length} more` : ''}
        </T>
      )}
    </View>
  );
}

/**
 * Under a finished turn's last message: "Worked 6 min · 14 steps · edited 2
 * files". One line, and the way into the sheet for that turn.
 */
export function WorkLine({
  message,
  work,
}: {
  message: AgentMessage;
  work: TurnWork;
  onError?: (text: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const router = useRouter();
  const chat = useActivityChat();
  if (work.stepCount === 0) return null;
  const label = workSummary(work);
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        router.push(activityRoute(message.agentId, work.startedAt, chat));
      }}
      // A caption line is 16pt tall: the slop makes it a 44pt target.
      hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Shows each step"
      style={({ pressed }) => [styles.worked, pressed && PRESSED]}
      testID="work-line"
    >
      <T variant="caption" color={colors.textMuted} style={styles.count}>
        {label}
      </T>
      <Icon name="chevron.right" size={iconSize.inline} color={colors.textMuted} />
    </Pressable>
  );
}

/** A finished turn's steps once read (`useTurnSteps`), or a line saying where they are. */
export function FinishedSteps({
  agent,
  message,
  work,
  said,
  onError,
}: {
  agent: Agent;
  message: AgentMessage;
  work: TurnWork;
  said?: AgentMessage[];
  onError: (text: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const steps = useTurnSteps(message.agentId, message.id, work, true);
  if (steps.state === 'ready') {
    return <TurnSteps agent={agent} work={steps.work} said={said} onError={onError} />;
  }
  const words =
    steps.state === 'reading'
      ? 'Reading the steps…'
      : steps.state === 'gone'
        ? 'Its steps are no longer kept.'
        : 'Couldn’t read the steps.';
  return (
    <View style={styles.steps}>
      <T variant="small" color={colors.textMuted}>
        {words}
      </T>
      {steps.state === 'failed' && (
        <Pressable
          onPress={steps.retry}
          accessibilityRole="button"
          hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
          style={({ pressed }) => [styles.toggle, pressed && PRESSED]}
        >
          <T variant="small" color={colors.textPrimary}>
            Try again
          </T>
        </Pressable>
      )}
    </View>
  );
}

/** What a command printed, last lines last, in the terminal's face. */
function Output({ lines }: { lines: string[] }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.output} testID="work-output">
      {lines.map((l, i) => (
        <T
          key={i}
          variant="caption"
          color={colors.textSecondary}
          numberOfLines={1}
          style={styles.mono}
          selectable
        >
          {l}
        </T>
      ))}
    </View>
  );
}

/** A quiet action in words: "Check on it", "Stop", "Stop this step". */
function TextAction({
  title,
  hint,
  busy,
  onPress,
}: {
  title: string;
  hint: string;
  busy: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      disabled={busy}
      hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ busy }}
      style={({ pressed }) => [(pressed || busy) && PRESSED]}
    >
      <T variant="small" color={colors.textPrimary}>
        {title}
      </T>
    </Pressable>
  );
}

/**
 * The step it's on, last in the list: a breathing dot where the others have
 * an icon, present tense at full strength, its own running timer, and under
 * it when it last showed life, the hint a known slow tool gets, its output,
 * and the quiet actions ("Check on it" and "Stop this step").
 */
function CurrentStep({
  agentId,
  work,
  call: live,
  now,
  asked,
  actions,
}: {
  agentId: string;
  work: TurnWork;
  call: LiveCall;
  now: number;
  asked?: Agent;
  /** The turn's own list (not a teammate's nested one): it offers the actions. */
  actions: boolean;
}) {
  const comp = useComputer();
  const colors = useColors();
  const styles = useStyles();
  const [outputOpenAt, setOutputOpenAt] = useState<number | null>(null);
  const [answer, setAnswer] = useState<{ at: number; text: string } | null>(null);
  const [busy, setBusy] = useState<'check' | 'step' | null>(null);
  const canStopStep = useServed('agents.stopStep');
  const canCheck = useServed('agents.checkOn');
  const outputOpen = outputOpenAt === live.startedAt;
  const note = outputNote(live);
  const timer = formatElapsed(now - live.startedAt);
  const quiet = quietLine(work, now);
  // Waiting on a teammate: its own group under this row says how it's going.
  const life = asked ? null : lifeLine(work, now);
  const hint = quiet ? null : slowHint(live, now, comp.your);
  const stopStep = actions && canStopStep && !quiet && offersStopStep(live, now);
  const check = actions && canCheck && !!quiet;
  const shownAnswer = answer?.at === live.startedAt ? answer.text : null;
  const ask = async (kind: 'check' | 'step', method: 'agents.checkOn' | 'agents.stopStep') => {
    setBusy(kind);
    try {
      setAnswer({ at: live.startedAt, text: await call(method, { agentId }) });
    } catch (error) {
      setAnswer({ at: live.startedAt, text: describeError(error) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={styles.stepBlock} testID="work-step-current">
      <Line
        lead={
          asked ? (
            <AgentKey
              id={asked.id}
              name={asked.name}
              color={asked.color}
              size={keySize.xs}
              state="working"
            />
          ) : (
            <Shimmer live={!quiet}>
              <Dot color={quiet ? colors.textMuted : colors.statusRunning} />
            </Shimmer>
          )
        }
        time={timer}
        spoken={`Now: ${live.label}, ${timer}`}
      >
        <T variant="small" color={colors.textStrong} numberOfLines={2} style={styles.now}>
          {live.label}
        </T>
      </Line>
      {(quiet || life || hint || shownAnswer) && (
        <View style={[styles.indent, styles.under]}>
          {quiet && (
            <T variant="caption" color={colors.textSecondary}>
              {quiet}
            </T>
          )}
          {life && (
            <T variant="caption" color={colors.textMuted} testID="life-line">
              {life}
            </T>
          )}
          {hint && (
            <T variant="caption" color={colors.textMuted}>
              {hint}
            </T>
          )}
          {shownAnswer && (
            <T variant="caption" color={colors.textSecondary} testID="check-answer">
              {shownAnswer}
            </T>
          )}
        </View>
      )}
      {live.kind === 'command' && (
        <View style={styles.indent}>
          <Toggle
            open={outputOpen}
            label={outputOpen ? 'Hide output' : 'Show output'}
            hint={outputOpen ? 'Hides what it is printing' : 'Shows what it is printing'}
            onPress={() => setOutputOpenAt(outputOpen ? null : live.startedAt)}
          />
          {outputOpen &&
            (note ? (
              <T variant="caption" color={colors.textMuted}>
                {note}
              </T>
            ) : (
              <Output lines={live.output ?? []} />
            ))}
        </View>
      )}
      {(check || stopStep) && (
        <View style={[styles.indent, styles.actions]}>
          {check && (
            <TextAction
              title="Check on it"
              hint={`Asks ${comp.the} what it’s doing, without stopping it`}
              busy={busy === 'check'}
              onPress={() => void ask('check', 'agents.checkOn')}
            />
          )}
          {stopStep && (
            <TextAction
              title="Stop this step"
              hint="Stops what it’s running now; it carries on from there"
              busy={busy === 'step'}
              onPress={() => void ask('step', 'agents.stopStep')}
            />
          )}
        </View>
      )}
    </View>
  );
}

/**
 * The live row, as on the desk (`AgentWorkingIndicator.tsx`): one row above
 * the composer while a turn runs, never a line of the conversation. The
 * agent's key, pressed while it works; what it's doing now, breathing; then
 * muted how many steps and how long ("Running npm test · 8 steps · 3m 1s");
 * a chevron. Waiting on a teammate it asked, it says whose step it is
 * ("Voice: Drafting the post") and the key is that teammate's. The whole row is
 * one button that opens the sheet on this turn; it never opens by itself.
 * Quiet ("No progress for 5 min"): the key rests and the words hold still;
 * "Check on it" is in the sheet, Stop in the composer.
 */
export function LiveStep({
  agent,
  label,
  bare = false,
}: {
  agent: Agent;
  /** The Mac's own words for the line (`workingLine`). */
  label: string;
  /** Under a speaker's name (a room): no key and no frame, the line on the prose's edge. */
  bare?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const router = useRouter();
  const chat = useActivityChat();
  const agents = useAgents();
  const work = agent.status.work;
  const ticking = work != null || !!liveCallShown(work, agent.status.activity);
  const now = useClock(ticking);
  const said = liveRowWords(agent, label, agents, now);
  const helper = said.helper;
  return (
    <Pressable
      onPress={() => {
        if (!work) return;
        haptic.select();
        router.push(activityRoute(agent.id, work.startedAt, chat));
      }}
      disabled={!work}
      hitSlop={bare ? { top: 12, bottom: 12 } : undefined}
      accessibilityRole="button"
      accessibilityLabel={said.spoken}
      accessibilityHint={work ? 'Shows each step as it works' : undefined}
      style={({ pressed }) => [bare ? styles.liveBare : styles.live, pressed && PRESSED]}
      testID="live-step"
    >
      {/* One key: whose step this is. Waiting on a teammate, that teammate's. */}
      {helper ? (
        <AgentKey
          id={helper.id}
          name={helper.name}
          color={helper.color}
          state="working"
          size={keySize.sm}
        />
      ) : (
        !bare && (
          <AgentKey
            id={agent.id}
            name={agent.name}
            color={agent.color}
            state={said.quiet ? 'idle' : 'working'}
            size={keySize.sm}
          />
        )
      )}
      {/* Words and count as one run of text: the row's gap is for the keys. */}
      <View style={styles.liveWords}>
        {/* Full strength breathing down to about secondary: the desk's range. */}
        <Shimmer live={!said.quiet} style={styles.liveText}>
          <T variant="small" color={colors.textPrimary} numberOfLines={1}>
            {said.words}
          </T>
        </Shimmer>
        {!!said.meta && (
          <T
            variant="small"
            color={colors.textMuted}
            numberOfLines={1}
            style={[styles.count, styles.meta]}
          >
            {`\u00a0· ${said.meta}`}
          </T>
        )}
      </View>
      {!!work && <Icon name="chevron.right" size={iconSize.inline} color={colors.textMuted} />}
    </Pressable>
  );
}

/** Stop, for the sheet's header: what the composer's Stop does. */
export function useStopTurn(agentId: string, onError: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await stop(agentId);
    } catch (error) {
      onError(describeError(error));
    } finally {
      setBusy(false);
    }
  };
  return { busy, stop: () => void run() };
}

const useStyles = makeStyles((colors) => ({
  steps: { gap: space.md },
  stepBlock: { gap: space.xs },
  // Icon, words, time: one grid for every row, the time on the first line.
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  // Centred on the words' first line (a small line is 20pt tall).
  icon: { width: LEAD, height: LEAD - space.xs, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, gap: space['2xs'] },
  note: { fontStyle: 'italic' as const },
  now: { fontFamily: fonts.medium },
  count: { fontVariant: ['tabular-nums'] },
  // Times share a right edge and never wrap.
  time: { minWidth: space['2xl'], textAlign: 'right' as const, paddingTop: space['2xs'] },
  indent: { paddingLeft: LEAD + space.sm },
  under: { gap: space['2xs'] },
  files: {
    marginTop: space.xs,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderDefault,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  more: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: TARGET },
  output: {
    marginTop: space.xs,
    padding: space.sm,
    borderRadius: radius.inner,
    backgroundColor: colors.surfaceControl,
    gap: space['3xs'],
  },
  mono: { fontFamily: fonts.mono },
  // A teammate's turn: behind a rule on the words' edge, under its key and name.
  group: {
    marginLeft: LEAD / 2,
    paddingLeft: LEAD / 2 + space.sm,
    borderLeftWidth: space['2xs'],
    borderLeftColor: colors.borderDefault,
    gap: space.md,
    paddingVertical: space.xs,
    marginTop: space.xs,
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  groupName: { fontFamily: fonts.medium, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space.xl, paddingTop: space.xs },
  worked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    // On the bubble's text edge (the bubble's 12pt padding).
    paddingLeft: space.md,
  },
  // One framed row, 44pt tall: a control, not a line of the conversation.
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TARGET,
    paddingHorizontal: space.md,
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderDefault,
    backgroundColor: colors.surfacePanel,
  },
  liveBare: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'stretch' },
  liveWords: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  liveText: { flexShrink: 1 },
  // The count and time never wrap: the words give way first.
  meta: { flexShrink: 0 },
}));
