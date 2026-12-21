/**
 * One agent's conversation: the header band, the messages, and the composer.
 * Scroll sticks to the bottom while you're at the bottom, and stays put when
 * you've scrolled up to read.
 *
 * What you send shows at once, before the backend has it: a pending bubble
 * that the persisted message takes over in place (same React key, so it
 * neither re-animates nor jumps), or that turns into "Not sent" if the send
 * fails.
 *
 * A reply streams in as a draft that grows in place; the finished message
 * carries the draft's id, so it takes over the same bubble without a flicker.
 *
 * @module components/agents/AgentChat
 */

import { ChatAnnouncer } from './ChatAnnouncer';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowDownIcon, PaperclipIcon, ListIcon } from '@/components/icons';
import { Button } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { TextButton } from '../primitives/TextButton';
import { AgentComposer } from './AgentComposer';
import { useOpenNeedsYou } from './NeedsYouQueue';
import { type AgentActions } from './AgentActions';
import { templateOf } from '../../lib/agentTemplates';
import { type ChiefIdea } from '../../lib/chiefIdeas';
import { RememberModal } from './AgentRemember';
import { useArrivals, useOpenFade, usePresence } from './useAgentMotion';
import { useDictation } from './useDictation';
import { dictationContext, dictationVocabulary } from '../../lib/dictation';
import { listProjects } from '../../lib/project';
import {
  useComposerAttachments,
  useFileDrop,
  type DraftAttachment,
} from './useComposerAttachments';
import { ConversationPage } from './ConversationPage';
import { useConversationPage } from '../../lib/agentPage';
import { cardToOpen, conversationKey, loadedConversation } from '../../lib/agentConversations';
import { foldRows, openOneFold } from './AgentGoBack';
import { rewoundIds } from '../../../packages/companion-protocol/src/rewind';
import { useQuoteSelection } from './useQuoteSelection';
import { ReplyContext, type ReplyApi } from './ReplyContext';
import { AgentTasksPanel } from './AgentTasksPanel';
import {
  ACTIVITY_HOME,
  ActivityDock,
  ActivityProvider,
  showsNeeds,
  useActivityPanel,
  useFitsBeside,
  useTeamArrivals,
} from './AgentActivity';
import { usePanelBesidePreview } from './usePanelBesidePreview';
import {
  bubbleColors,
  colorwayOf as keyColorway,
  keyLookFor,
} from '../../../packages/companion-protocol/src';
import { replyTargetOf } from '../../lib/replyTo';
import { useCommands } from '../../commands/useCommands';
import { FreshHint, WorkingIndicator } from './AgentChatItems';
import { needsOkLine } from '../../../packages/companion-protocol/src/workIndicator';
import { lastStepAt } from '../../../packages/companion-protocol/src/chatter';
import { turnSideLines } from '../../../packages/companion-protocol/src/turnLines';
import { TurnChatterContext } from './AgentWork';
import { useAgentProjects } from './AgentProject';
import { ResultChatProvider } from './AgentResult';
import { AgentGalleryProvider } from './AgentGallery';
import { RoomWorkingPlace } from './AgentRoomParts';
import { takeHandedRevision } from '../../lib/agentRooms';
import { useConversationState } from './useConversationState';
import { useSendMessage } from './useSendMessage';
import { useStableEvent } from '../../hooks/useStableEvent';
import { ChiefStarters, PlainStarters, TemplateStarters } from './AgentChatStarters';
import { AgentChatBars } from './AgentChatBars';
import { ChatLoading, EmptyChat, EngineMissing } from './AgentChatEmpty';
import { AgentChatHeader } from './AgentChatHeader';
import { chatRows, HELD_ID, isFreshAsk } from './AgentChatRows';
import { useChatScroll, useMountedRows } from './useChatScroll';
import { useGoBack } from './useGoBack';
import {
  agentColorway,
  answerApproval,
  buildChatItems,
  createCheckIn,
  drivingBriefId,
  newestPeerGroups,
  isQueued,
  retryExtras,
  retrySourceFor,
  continuesFrom,
  CONTINUE_TEXT,
  resendable,
  retryNote,
  whenAt,
  mentionedAgents,
  isImportInterviewActivity,
  plainActivity,
  approvalSeries,
  newestResults,
  resultVersions,
  type ResultCard,
  foldResultReplies,
  stopAgent,
  type Agent,
  type AgentTurn,
  type ChatItem,
  type AgentMessage,
  type AgentRef,
  type ResultRef,
  engineCantAsk,
  engineIsReady,
  showsStarters,
  failedTurn,
  needsYou,
} from '../../lib/agents';
import { chatBody } from '../../lib/chatMount';
import { AgentStarters } from './AgentStarters';
import { BlockReplyContext, type BlockReply } from './blocks/blockReply';
import { answerAfter } from '../../../packages/companion-protocol/src/blocks';
import { newestSaid } from '../../../packages/companion-protocol/src/proseChoices';
import {
  agentIn,
  ensureViewing,
  getAgentsSnapshot,
  chatUnreadable,
  loadMessages,
  refreshAgents,
  useAgentsSelector,
  useLiveAgent,
} from '../../lib/agentsStore';
import { asCommandError, formatCommandError } from '../../lib/errors';
import { ImportGuideAsk, ImportGuideProvider, useImportGuide } from './ImportGuide';
import { ChiefPhoneOffer, reachedFirstResult } from './ChiefPhoneOffer';
import { announcementShows, ChiefAnnouncement } from './ChiefAnnouncement';
import { foldQuietRuns } from './AgentRoutineLine';
import { quietRunGroups } from '../../lib/routineLines';
import {
  ANNOUNCEMENT,
  announcementAnsweredThisLaunch,
  useAnnouncementPending,
} from '../../lib/announcements';
import { ChromeNotice } from './ChromeNotice';
import { reachedForChrome } from '../../lib/userChrome';
import { TeamSetupCard } from './TeamSetupCard';
import { setupAnchorTs, setupItemIndex, useTeamSetup } from '../../lib/teamSetup';
import { useOptionalToast } from '../../contexts/ToastContext';
import { composerDraft, setComposerDraft } from '../../lib/composerDraft';
import { useAccentScope } from '../../lib/accent';
import { AccentScopeProvider } from '../../contexts/AccentScopeContext';
import { guardRow, useGuardedRows } from './AgentsErrorBoundary';
import { scrollMotion } from '../../lib/motion';

/** The message ids a chat item stands for (a divider, none). */
function chatItemIds(item: ChatItem): string[] {
  if (item.type === 'message') return [item.message.id];
  if (item.type === 'day') return [];
  return item.messages.map((m) => m.id);
}

interface AgentChatProps extends AgentActions {
  agent: Agent;
  onOpenAgent: (agentId: string) => void;
  onSetUpEngine: () => void;
  /** The expired-login remedy on an error line. */
  onSignIn: () => void;
  /** An error line's remedy when its engine isn't on this Mac: install it. */
  onInstallEngine?: () => void;
  onImport: () => void;
  /** The Chief's phone offer, once the first result is in: open the Phone panel. */
  onSetUpPhone?: () => void;
  /** Esc in the composer: true if something above it (search) took it. */
  onEscape?: () => boolean;
  /** Below the compact breakpoint the sidebar is gone; the header carries navigation. */
  compact?: { onGoHome: () => void; onGoProjects: () => void };
  /** A search result to scroll to and flash; `onJumped` is called once it's shown. */
  jumpTo?: string | null;
  onJumped?: () => void;
  /**
   * Open the chat on one line, in its own conversation (switching to it):
   * how a card waiting elsewhere in this agent's chat is reached.
   */
  onOpenMessage?: (agentId: string, messageId: string, conversation?: string) => void;
  /** Words put in the composer for you to finish ("Set up an agent that "); `n` asks again. */
  prefill?: { text: string; n: number } | null;
  /** "Apps your agents can use", for a ready-made agent that needs one. */
  onOpenApps?: () => void;
  /** The Chief's "More ideas…": the gallery of things to ask it. */
  onMoreIdeas?: () => void;
}

/**
 * Who the @mention picker offers and what it shows of them, in any order: the
 * sidebar order changes with every message anywhere, and the chat isn't
 * re-rendered for that. The order is read when the picker is (`draft`).
 */
const mentionKey = (a: Agent) => `${a.id}\u0000${a.name}\u0000${a.color}\u0000${a.role}`;
const sameMentionable = (a: Agent[], b: Agent[]) => {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map(mentionKey));
  return b.every((x) => keys.has(mentionKey(x)));
};

/**
 * Memoised, and fed only this agent and stable callbacks: a status event for
 * any other agent leaves the conversation on screen alone.
 */
export const AgentChat = memo(function AgentChat({
  agent: shownAgent,
  onOpenAgent,
  onSetUpEngine,
  onSignIn,
  onInstallEngine,
  onSetUpPhone,
  onEscape,
  compact,
  jumpTo,
  onJumped,
  onOpenMessage,
  prefill,
  onOpenApps,
  onMoreIdeas,
  ...actions
}: AgentChatProps) {
  // Its turn's progress, live: the Agents view hands over its layout copy.
  const agent = useLiveAgent(shownAgent);
  // Everything in this conversation takes on the agent's colour.
  const accentScope = useAccentScope(agent.color);
  // Your bubble: the key's face colour with the ink both desk and phone pick the
  // same way (`bubbleColors`, shared), so a key never has different ink on each.
  const bubbleVars = useMemo(() => {
    const b = bubbleColors(keyColorway(keyLookFor(agent).colorway).face);
    return { '--bubble-user-fill': b.fill, '--bubble-user-ink': b.ink } as CSSProperties;
  }, [agent]);
  // The conversation on screen (`agentConversations`): its own lines, kept
  // under its own key. Unknown for a moment on first open, while the Mac
  // says which one the user was last in.
  const viewing = useAgentsSelector((s) => s.viewing[agent.id]);
  useEffect(() => {
    void ensureViewing(agent.id);
  }, [agent.id]);
  const chatKey = viewing ? conversationKey(agent.id, viewing) : null;
  // This conversation's living page: a rewind's confirm says it stays as it is.
  const livingPage = useConversationPage(agent.id, viewing);
  const chatLoaded = useAgentsSelector((s) => (chatKey ? Boolean(s.messages[chatKey]) : true));
  useEffect(() => {
    if (chatKey && !chatLoaded) void loadMessages(chatKey);
  }, [chatKey, chatLoaded]);
  // This chat's slices only: another agent's reply streaming doesn't touch it.
  const messages = useAgentsSelector((s) => (chatKey ? s.messages[chatKey] : undefined));
  const importChoice = useAgentsSelector((s) => s.importChoice);
  const engineReady = useAgentsSelector((s) =>
    engineIsReady(agent.engine, s.engines, s.engineReady)
  );
  /** Installed but signed out: the blocked composer offers sign-in, not an install. */
  const engineInstalled = useAgentsSelector(
    (s) => s.engines.find((e) => e.id === agent.engine)?.installed ?? false
  );
  // An engine whose turns can't stop to ask refuses instead: said where you talk to it.
  const cantAsk = useAgentsSelector((s) => engineCantAsk(agent.engine, s.engines));
  const hasOlder = useAgentsSelector((s) => (chatKey ? (s.older[chatKey] ?? false) : false));
  // A reply streaming in a room is the room's: shown there, not here as if
  // it were for you (the working line says where it is answering). So is
  // one streaming in another of its conversations.
  const inRoom = agent.status.state !== 'idle' ? agent.status.room : undefined;
  const elsewhere =
    agent.status.state !== 'idle' &&
    !inRoom &&
    Boolean(viewing) &&
    loadedConversation(agent) !== viewing;
  // Every line it has, whatever the conversation: what waits on you (its
  // cards) is the agent's, said in every conversation.
  const allLines = useAgentsSelector((s) => s.messages[agent.id]);
  // Opened while its row says "Needs your OK": on the card, in whichever of
  // its conversations holds it (the conversation the user was last in may
  // not), once per agent opened. A search hit being jumped to comes first.
  const landedFor = useRef<string | null>(null);
  const waitsOnYou = needsYou(agent);
  useEffect(() => {
    if (!onOpenMessage || !viewing || !allLines || landedFor.current === agent.id) return;
    landedFor.current = agent.id;
    if (!waitsOnYou || jumpTo) return;
    const card = cardToOpen(allLines);
    if (card) onOpenMessage(agent.id, card.message.id, card.conversation);
  }, [agent.id, viewing, allLines, waitsOnYou, jumpTo, onOpenMessage]);
  // A reply lands whole: its words aren't drawn while they are being written
  // (the working line stays until the finished message arrives), so the
  // history never holds a growing draft (docs/guide/chat.md).
  const { showToast } = useOptionalToast();
  // Kept outside the component: an agent opening a project switches this
  // window away from Agents and back, and a restart reopens the chat, and
  // what you were typing survives both (`chatRestore`). Only the composer
  // reads it as it changes (`useComposerDraft`): a keystroke doesn't
  // re-render the conversation.
  const getDraft = useCallback(() => composerDraft(agent.id), [agent.id]);
  const setDraft = useCallback((text: string) => setComposerDraft(agent.id, text), [agent.id]);
  // On its way, quoted, answered, revised or edited: each conversation's own.
  // "Ask for changes" in a room opens this chat with the request staged.
  const conversationState = useConversationState(viewing, () => takeHandedRevision(agent.id));
  const { sent, pending, quotes, replying, revising, editing, compose } = conversationState;
  // ↑ in an empty composer: the last thing you said here, back in the field
  // to change and send again (it goes as a new message; the old one stays).
  const lastSent = useStableEvent((): string | null => {
    const mine = sent;
    for (let i = mine.length - 1; i >= 0; i--) if (mine[i].text.trim()) return mine[i].text;
    const said = messages ?? [];
    for (let i = said.length - 1; i >= 0; i--) {
      if (said[i].kind === 'user' && said[i].text.trim()) return said[i].text;
    }
    return null;
  });
  const [atBottom, setAtBottom] = useState(true);
  // The lines fade in only when the window is surely seen, and the fade is
  // taken off shortly after either way: a hidden window suspends the
  // animation and held every line at opacity 0 (`fadeOnOpen`).
  const fadeIn = useOpenFade();
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // A request drafted elsewhere (New agent's "Ask your Chief of Staff"): in
  // the composer, caret at its end, for you to finish and send.
  useEffect(() => {
    if (!prefill) return;
    setDraft(prefill.text);
    const frame = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(prefill.text.length, prefill.text.length);
    });
    return () => cancelAnimationFrame(frame);
  }, [prefill?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const micRef = useRef<HTMLButtonElement>(null);
  const getVocabulary = useCallback(
    async () =>
      dictationVocabulary(
        getAgentsSnapshot().agents.map((a) => a.name),
        (await listProjects().catch(() => [])).map((p) => p.name)
      ),
    []
  );
  // The names pass reads the last few messages here (lib/dictation).
  const getContext = useStableEvent(() =>
    dictationContext(
      (Array.isArray(messages) ? messages : [])
        .filter((m) => m.kind === 'user' || m.kind === 'agent')
        .map((m) => ({ who: m.kind === 'user' ? 'Me' : agent.name, text: m.text }))
    )
  );
  const dictation = useDictation({
    getDraft,
    setDraft,
    getVocabulary,
    getContext,
    meterRef: micRef,
    enabled: engineReady,
    holdOnSend: true,
  });
  const held = dictation.held;
  // A held message is already in the chat: the field is an ordinary empty one again.
  const composerDictation = useMemo(
    () => (held === null ? dictation : { ...dictation, phase: 'idle' as const }),
    [dictation, held]
  );
  const dictating = dictation.phase !== 'idle';
  const sectionRef = useRef<HTMLElement>(null);

  const [tasksOpen, setTasksOpen] = useState(false);
  // What a turn is doing, beside the chat: one panel, for this conversation.
  // It opens by itself on the running turn's first step, where it fits.
  const [dockRef, panelFits] = useFitsBeside();
  const liveTurn = agent.status.state === 'idle' ? undefined : agent.status.work?.startedAt;
  const liveSteps = agent.status.work?.stepCount ?? 0;
  // On the Chief's chat it is the team's: it also opens when something new
  // needs you or anyone starts working.
  const teamArrivals = useTeamArrivals(agent.isMain);
  const autoActivity = useMemo(
    () => ({
      turn:
        liveTurn !== undefined && liveSteps > 0 ? { agentId: agent.id, startedAt: liveTurn } : null,
      fits: panelFits,
      team: teamArrivals,
    }),
    [agent.id, liveTurn, liveSteps, panelFits, teamArrivals]
  );
  // Beside an open preview with no room for it, it is tucked, not laid over the chat.
  const activityPanel = usePanelBesidePreview(useActivityPanel(chatKey, autoActivity));
  const showActivity = activityPanel.api.toggle;
  // Its requests are open as cards in the panel: the chat says them quietly.
  const needsInPanel = showsNeeds(activityPanel.target, agent);
  const panelOpen = activityPanel.target !== null;
  useCommands(
    () => [
      {
        id: 'agents.showActivity',
        title: agent.isMain ? 'Show the team panel' : 'Show what it’s doing',
        icon: <ListIcon size={14} />,
        category: 'action',
        keywords: [
          'activity',
          'steps',
          'live',
          'feed',
          'working',
          'progress',
          'watch',
          'team',
          'needs you',
          'done',
          'panel',
        ],
        // Open already, it would close it: the panel's own button does that.
        when: () => !panelOpen || !needsInPanel,
        run: () => {
          // Open on another page (an agent's steps, a finished turn): back to its first.
          if (panelOpen) activityPanel.api.show(ACTIVITY_HOME);
          else showActivity(ACTIVITY_HOME);
        },
      },
    ],
    [agent.isMain, panelOpen, needsInPanel, showActivity, activityPanel.api]
  );
  /** A starter's brief typed in with its blank still empty: not sendable as it is. */
  const [unfilled, setUnfilled] = useState<string | null>(null);
  /** The Chief's starter last typed in, for the line on where routines run. */
  const [pickedIdea, setPickedIdea] = useState<ChiefIdea | null>(null);
  // Driving an agent by hand (take over) was removed; an older Mac never
  // sends it to this build, so this stays false.
  const driven = Boolean(agent.takeover);
  const [remembering, setRemembering] = useState<AgentMessage | null>(null);

  // Who you can @mention here: everyone else on the team (the composer's
  // picker lists them in sidebar order).
  const mentionSet = useAgentsSelector(
    (s) => s.agents.filter((a) => !a.hidden && a.id !== agent.id),
    sameMentionable
  );
  const mentionsIn = (text: string): AgentRef[] =>
    mentionedAgents(text, mentionSet).map(({ id, name }) => ({ id, name }));

  const toastError = useCallback((message: string) => showToast(message, 'error'), [showToast]);
  const attachments = useComposerAttachments(toastError);
  const { over: dropping, dom: dropHandlers } = useFileDrop(
    sectionRef,
    engineReady,
    (paths) => void attachments.addPaths(paths),
    (files) => attachments.addFiles(files)
  );
  const { pick } = attachments;
  const pickFiles = useCallback(() => {
    pick().catch((error: unknown) => toastError(String(error)));
  }, [pick, toastError]);

  // Quotes wait above the text as chips; each ⌘L adds one.
  const insertQuote = useCallback(
    (text: string) => {
      compose((now) => ({ quotes: [...now.quotes, text] }));
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [compose]
  );
  const removeQuote = useCallback(
    (index: number) => compose((now) => ({ quotes: now.quotes.filter((_, i) => i !== index) })),
    [compose]
  );
  const quoting = useQuoteSelection(scrollRef, sectionRef, insertQuote);

  useCommands(
    () => [
      {
        id: 'agents.attachFiles',
        title: `Attach files for ${agent.name}…`,
        icon: <PaperclipIcon size={14} />,
        category: 'navigation',
        keywords: ['agents', 'upload', 'image', 'screenshot', 'file', 'paperclip'],
        when: () => engineReady,
        run: pickFiles,
      },
    ],
    [agent.name, engineReady, pickFiles]
  );

  // Typing with the history focused (a clicked message, the scroll area)
  // writes in the composer, as in a messaging app: focus moves on the key
  // down, so the character itself lands in the field. Space, arrows and
  // shortcuts keep scrolling and acting where they are; a field inside a card
  // (a secret, a note) keeps its own keys.
  const typeIntoComposer = useCallback((event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key.length !== 1 || event.key === ' ' || event.nativeEvent.isComposing) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"], [role="menu"]')) return;
    const input = inputRef.current;
    if (!input || input.readOnly || input.disabled) return;
    input.focus({ preventScroll: true });
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, []);

  // Focus the composer on open (mounted once per agent, keyed by id, so the
  // draft starts empty) and again when dictation ends, wherever it started.
  useEffect(() => {
    if (!dictating) inputRef.current?.focus();
  }, [dictating]);

  // A pending bubble gives way as soon as its message is in the store, which
  // can be before the send call returns (the backend's event can win). The
  // persisted message then renders under the pending bubble's key.
  const { shown, aliases, failed, sending } = useMemo(() => {
    const list = foldResultReplies(messages ?? []);
    const aliases = new Map<string, string>();
    const local: AgentMessage[] = [];
    const failed = new Set<string>();
    const sending = new Map<string, DraftAttachment[]>();
    for (const p of sent) {
      const match =
        list.find((m) => m.id === p.id) ??
        list.find(
          (m) => m.kind === 'user' && m.text === p.text && m.ts >= p.ts - 5000 && !aliases.has(m.id)
        );
      if (match) {
        aliases.set(match.id, p.key);
        continue;
      }
      local.push({
        id: p.key,
        agentId: agent.id,
        ts: p.ts,
        kind: 'user',
        text: p.text,
        mentions: p.mentions,
        ...(p.revises ? { revises: p.revises } : {}),
        ...(p.replyTo ? { replyTo: p.replyTo } : {}),
      });
      if (p.failed) failed.add(p.key);
      else if (p.files) sending.set(p.key, p.files);
    }
    // Sent while dictation still tidies it: here at once, dimmed, until it goes.
    if (held !== null)
      local.push({ id: HELD_ID, agentId: agent.id, ts: Date.now(), kind: 'user', text: held });
    return { shown: [...list, ...local], aliases, failed, sending };
  }, [messages, sent, agent.id, held]);

  // What the rows read from the agent. A status or activity change re-renders
  // the header and the indicator, never the history.
  const rowAgent = useMemo(() => agent, [agent.id, agent.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const projectsCtx = useAgentProjects();
  // Whose home a picture in the gallery lives in: this agent, or one whose
  // line shows here (a peer's), read when the picture opens.
  const galleryAgentOf = useCallback(
    (id: string) => (id === rowAgent.id ? rowAgent : agentIn(getAgentsSnapshot().agents, id)),
    [rowAgent]
  );
  // Tints for @mentions (each agent's key colourway), keyed by the
  // colourways themselves: a status event elsewhere gives a new agents list
  // but the same colourways.
  const colorKey = useAgentsSelector((s) =>
    s.agents.map((a) => `${a.id}:${agentColorway(a)}`).join(' ')
  );
  // Who exists, and who is visible, as strings: the same for every status event.
  const allIds = useAgentsSelector((s) => s.agents.map((a) => a.id).join(' '));
  const visibleIds = useAgentsSelector((s) =>
    s.agents
      .filter((a) => !a.hidden)
      .map((a) => a.id)
      .join(' ')
  );
  const existing = useMemo(() => new Set(allIds.split(' ')), [allIds]);
  const visible = useMemo(() => new Set(visibleIds.split(' ')), [visibleIds]);
  const colorwayOf = useMemo(() => {
    const colors = new Map(colorKey.split(' ').map((pair) => pair.split(':') as [string, string]));
    return (id: string) => colors.get(id);
  }, [colorKey]);

  // Another agent's request (a question its project session is waiting on)
  // is offered here one way only: the "Review <name>'s request" chip at the
  // foot, which opens the same card in place. Not also as a full card inline.
  // Keyed by the owners themselves: the same owners must not rebuild the history.
  const foreignKey = useMemo(() => {
    const owners = new Set<string>();
    for (const m of shown) {
      const owner = m.approval?.prompt?.owner.id;
      if (!owner || owner === agent.id) continue;
      if (visible.has(owner)) owners.add(owner);
    }
    return [...owners].sort().join(' ');
  }, [shown, agent.id, visible]);
  const foreignOwners = useMemo(
    () => new Set(foreignKey ? foreignKey.split(' ') : []),
    [foreignKey]
  );
  const owned = useMemo(
    () =>
      foreignOwners.size === 0
        ? shown
        : shown.filter((m) => !foreignOwners.has(m.approval?.prompt?.owner.id ?? '')),
    [shown, foreignOwners]
  );
  // What it said on the way through a turn goes in the turn's steps, not the
  // chat: the chat keeps the answer (`turnChatter`; a display grouping only).
  // Read from the running turn only its start and its newest step, so a
  // status tick (every second) doesn't rebuild the history.
  const runningWork = agent.status.state === 'idle' ? null : agent.status.work;
  const runStart = runningWork?.startedAt ?? null;
  const runLast = runningWork ? lastStepAt(runningWork) : null;
  // Remarks on the way and what it sent teammates mid-turn, by the rule the
  // phone uses too (`turnSideLines`).
  const side = useMemo(
    () =>
      turnSideLines(
        owned,
        runStart === null
          ? null
          : {
              startedAt: runStart,
              stepCount: 0,
              steps: [],
              fileCount: 0,
              lastStepAt: runLast ?? undefined,
            },
        jumpTo
      ),
    [owned, runStart, runLast, jumpTo]
  );
  const hiddenKey = [...side.hidden].join(' ');
  const listed = useMemo(() => {
    if (!hiddenKey) return owned;
    const hidden = new Set(hiddenKey.split(' '));
    return owned.filter((m) => !hidden.has(m.id));
  }, [owned, hiddenKey]);
  const chatterLines = useMemo(
    () => ({ byAnchor: side.byAnchor, live: side.live, openAgent: onOpenAgent }),
    [side, onOpenAgent]
  );
  // The agent's open copy of its project: only its newest card offers Keep /
  // Discard, and that card reads the live status (it waits while working).
  const copyId = agent.copy?.id;
  const liveCopyCard = useMemo(() => {
    if (!copyId) return null;
    for (let i = shown.length - 1; i >= 0; i--) {
      const m = shown[i];
      if (m.kind === 'changes' && m.changes?.copy?.id === copyId) return m.id;
    }
    return null;
  }, [shown, copyId]);
  // Said in a room, a line folds to "Replied in <room>", except the card for
  // its open copy (Keep / Discard stays here too) and lines from a room that
  // is gone, which have nowhere else to be read.
  const roomsLoaded = useAgentsSelector((s) => s.roomsLoaded);
  const roomIds = useAgentsSelector((s) => s.rooms.map((r) => r.id).join(' '));
  const items = useMemo(() => {
    const rooms = new Set(roomIds ? roomIds.split(' ') : []);
    return buildChatItems(listed, {
      unfolded: liveCopyCard,
      folds: (roomId) => !roomsLoaded || rooms.has(roomId),
    });
  }, [listed, liveCopyCard, roomsLoaded, roomIds]);
  const { startIndex, setMountFrom } = useMountedRows(items, chatKey);
  // What the message area shows: loading, couldn't read, the welcome, or the lines.
  const body = chatBody(messages, items.length, chatUnreadable(chatKey));
  const copyAgent = liveCopyCard ? agent : undefined;
  // Each result's newest version is drawn in full; older ones fold.
  const newestResult = useMemo(() => new Set(newestResults(shown).values()), [shown]);
  // Every version of each result, for a card's version switcher (v1 · v2).
  // Kept as the same Map while no result changed: `shown` is a new array for
  // every streamed draft (40 ms), and a new Map here re-rendered every result
  // card in the history through the context below (100 renders in a 3.5 KB
  // reply at 2,000 lines).
  const versionsRef = useRef<Map<string, ResultCard[]> | null>(null);
  const versionsByResult = useMemo(() => {
    const next = resultVersions(shown);
    const prev = versionsRef.current;
    const same =
      prev !== null &&
      prev.size === next.size &&
      [...next].every(([id, cards]) => {
        const was = prev.get(id);
        return was?.length === cards.length && cards.every((c, i) => c === was[i]);
      });
    if (same) return prev;
    versionsRef.current = next;
    return next;
  }, [shown]);
  /** Nothing yet but what the Chief said first: the user hasn't spoken. */
  const greetingOnly =
    agent.isMain &&
    shown.length > 0 &&
    shown.every((m) => m.kind === 'agent') &&
    agent.status.state === 'idle';
  // The Chief's greeting (its first line) and scripted steps type themselves out.
  const chiefScripts = agent.isMain;
  const firstShownId = shown[0]?.id;
  /** The Chief just asked "what do you want me to do?" (they started fresh). */
  const lastShown = shown[shown.length - 1];
  const freshAsked =
    agent.isMain &&
    agent.status.state === 'idle' &&
    lastShown?.kind === 'agent' &&
    isFreshAsk(lastShown);
  const templateFirstOpen =
    !agent.isMain &&
    agent.template !== undefined &&
    shown.length > 0 &&
    shown.every((m) => m.kind === 'note') &&
    agent.status.state === 'idle';
  /** A new agent's welcome is up and the user hasn't spoken: its own starters. */
  const firstOpen = !agent.isMain && agent.status.state === 'idle' && showsStarters(agent, shown);
  const livePeerLines = useMemo(() => newestPeerGroups(items), [items]);
  const similar = useMemo(() => approvalSeries(items), [items]);
  // Cards waiting in this chat. One shows as itself; two or more never stack:
  // they are one "Waiting on you" line where the newest was, and live in
  // Needs you (the owner, 17 Dec 2026: "there's 8 bazillion different things").
  const waitingHereCards = useMemo(
    () =>
      items.flatMap((item) =>
        item.type === 'message' &&
        item.message.kind === 'approval' &&
        item.message.approval?.status === 'pending'
          ? [item.message]
          : []
      ),
    [items]
  );
  const stacked =
    waitingHereCards.length > 1 || (needsInPanel && waitingHereCards.length > 0)
      ? waitingHereCards
      : null;
  // "Setting up your team", in the Chief's chat after an import. Its logins
  // are answered on it, so they aren't offered again as "Review X's request".
  const teamSetup = useTeamSetup();
  const setupHere = agent.isMain ? teamSetup : null;
  // First run's "bring your agents over", step by step in this chat.
  const guideLive = useImportGuide(agent.isMain);
  // The card sits where it was posted, like a message: everything said
  // after it comes below it (-1: above the lines loaded so far).
  const setupAt = useMemo(
    () => (setupHere ? setupItemIndex(items, setupAnchorTs(setupHere, listed), hasOlder) : -1),
    [setupHere, items, listed, hasOlder]
  );
  // These read only the turn's state and start, and a take-over's: not the
  // activity line that changes with every step.
  const turnState = agent.status.state;
  const turnSince = agent.status.since;
  const takeoverSince = agent.takeover?.since;
  // Your messages the turn took mid-turn: joined, so a new status with the
  // same ids doesn't rebuild everything that reads the turn.
  const handedKey = agent.status.work?.handed?.join('\n') ?? '';
  const heardKey = agent.status.work?.heard?.join('\n') ?? '';
  const turn = useMemo(
    () =>
      ({
        status: { state: turnState, since: turnSince },
        takeover: takeoverSince === undefined ? undefined : { since: takeoverSince },
        handed: handedKey ? handedKey.split('\n') : undefined,
        heard: heardKey ? heardKey.split('\n') : undefined,
      }) satisfies AgentTurn,
    [turnState, turnSince, takeoverSince, handedKey, heardKey]
  );
  const drivingId = useMemo(() => drivingBriefId(items, turn), [items, turn]);
  // Retry belongs to the newest failure only, and only if nothing was said
  // since. It sends that message again whole: its words and its files.
  const retrySource = useMemo(() => retrySourceFor(shown), [shown]);
  // Cut off and not picked up by itself: Continue instead.
  const continuing = useMemo(() => continuesFrom(shown), [shown]);
  const retryId = retrySource || continuing ? shown[shown.length - 1].id : null;
  // Mid-turn, what you send waits for the next turn. The newest waiting
  // message says so and offers to interrupt instead.
  const busy = agent.status.state !== 'idle';
  // What a rewind passed over in the conversation on screen, folded.
  const conversationList = useAgentsSelector((s) => s.conversations[agent.id]);
  const rewinds = conversationList?.items.find((c) => c.id === viewing)?.rewinds;
  const rewound = useMemo(() => rewoundIds(rewinds), [rewinds]);
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleFold = useCallback((id: string) => setOpenFolds((open) => openOneFold(open, id)), []);
  // Lines still on their way have no place in the log to go back to yet.
  const localIds = useMemo(() => new Set(pending.map((p) => p.key)), [pending]);
  const { goBack, onGoBack, editCode, dialogs } = useGoBack({
    agent,
    viewing,
    busy,
    driven,
    shown,
    localIds,
    rewound,
    composing: conversationState,
    typeWords: (text) => typeStarter(text),
    page: livingPage?.title,
  });
  const queuedId = useMemo(() => {
    const waiting = shown.filter((m) => !failed.has(m.id) && isQueued(m, turn));
    return waiting[waiting.length - 1]?.id ?? null;
  }, [shown, failed, turn]);
  // A card left open after the turn ended is not "working": no dots, no Stop.
  const working = agent.status.state === 'working';
  // What waits on you, said on the working row with a real Review: it opens
  // Needs you on the first waiting card.
  const openNeedsYou = useOpenNeedsYou();
  const needsOk = useMemo(() => {
    const pending = (messages ?? []).filter((m) => m.approval?.status === 'pending');
    if (pending.length === 0) return undefined;
    return {
      line: needsOkLine(pending.map((m) => m.approval!)),
      onReview: () => openNeedsYou(pending[0].id),
    };
  }, [messages, openNeedsYou]);
  const waitingHere = agent.status.state === 'waiting' && !!needsOk;
  // The working line stays until the reply is there; it lands whole.
  // While the panel lists what waits, the chat keeps to its one quiet line.
  const indicator = usePresence(working || (waitingHere && !needsInPanel));
  const jump = usePresence(!atBottom);
  // What it's doing now goes above what's waiting: the indicator sits before
  // the run of queued messages at the end, not under them.
  const queuedFrom = useMemo(() => {
    let from = items.length;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type === 'day') continue;
      if (item.type !== 'message' || !isQueued(item.message, turn)) break;
      from = i;
    }
    // Leave a day divider that opens the run above the indicator, with its day.
    while (from < items.length && items[from].type === 'day') from++;
    return from;
  }, [items, turn]);

  // Only lines that arrive while the chat is open animate in.
  const messageIds = useMemo(() => messages?.map((m) => m.id), [messages]);
  const isArrived = useArrivals(messageIds);
  const arrivedAt = useCallback(
    function arrivedAt(index: number): boolean {
      const item = items[index];
      if (!item) return false;
      if (item.type === 'day') return arrivedAt(index + 1);
      return isArrived(item.type === 'message' ? item.message.id : item.messages[0].id);
    },
    [items, isArrived]
  );
  const newestArrived = arrivedAt(items.length - 1);

  const { messagesRef, onScroll, scrollToBottom } = useChatScroll({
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
  });

  const staged = attachments.items;

  const { sendText, send, retry, interruptNow } = useSendMessage({
    agent,
    viewing,
    composing: conversationState,
    attachments,
    getDraft,
    setDraft,
    dictating,
    noteSent: (typed) => dictation.noteSent(typed),
    mentionsIn,
    undoCode: editCode.undo,
    toBottom: () => {
      atBottomRef.current = true;
    },
  });

  /** A starter: sent, and the composer ready for the answer to whatever it asks back. */
  const sendStarter = (text: string) => {
    sendText(text);
    inputRef.current?.focus();
  };

  /** Words in the composer, caret at the end, for the user to finish and send. */
  const typeStarter = (text: string) => {
    setDraft(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(text.length, text.length);
    });
  };

  /**
   * How a block's answer goes back (`blocks/blockReply.tsx`): sent as your
   * message, or typed into the composer when the blocks came from a turn
   * reading outside text. Kept stable, so a new message doesn't redraw
   * every chart.
   */
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const replyApi = useMemo<ReplyApi>(
    () => ({
      reply: (m) => {
        compose({ replying: replyTargetOf(m, agent.name) });
        requestAnimationFrame(() => inputRef.current?.focus());
      },
      cancel: () => compose({ replying: null }),
      has: (id) => shownRef.current.some((m) => m.id === id),
      jump: (id) => {
        const row = messagesRef.current?.querySelector<HTMLElement>(
          `[data-message-ids~="${CSS.escape(id)}"]`
        );
        if (!row) return false;
        row.scrollIntoView({ block: 'center', behavior: scrollMotion() });
        row.setAttribute('data-flash', '');
        window.setTimeout(() => row.removeAttribute('data-flash'), 700);
        return true;
      },
    }),
    // inputRef and messagesRef are stable refs.

    [agent.name, compose, messagesRef]
  );
  const replySend = useStableEvent((text: string) => sendStarter(text));
  const replyStage = useStableEvent((text: string) => typeStarter(text));
  const blockReply = useMemo<BlockReply>(
    () => ({
      send: replySend,
      stage: replyStage,
      answerOf: (id) => answerAfter(shownRef.current, id),
      newest: () => newestSaid(shownRef.current),
    }),
    // A message arriving can answer a block: re-read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replySend, replyStage, shown.length]
  );

  /** An idea for the Chief: its brief typed out for the user to finish, nothing sent. */
  // The brief goes in with its blank at the end and the caret on it; until
  // something is written there, it can't be sent (`unfilled`).
  const startIdea = (idea: ChiefIdea) => {
    setUnfilled(idea.text);
    setPickedIdea(idea);
    typeStarter(idea.text);
  };
  const chiefStarters = (
    <ChiefStarters onIdea={startIdea} onMore={onMoreIdeas} picked={pickedIdea} />
  );
  const template = agent.isMain ? null : templateOf(agent);
  const templateStarters = template && (
    <TemplateStarters
      template={template}
      engine={agent.engine}
      onStarter={(s) => (s.send ? sendStarter(s.text) : typeStarter(s.text))}
      onOpenApps={onOpenApps}
    />
  );

  const retryFailed = () => {
    if (continuing) {
      sendText(CONTINUE_TEXT);
      return;
    }
    if (!retrySource) return;
    sendText(retrySource.text, false, retryExtras(agent, retrySource));
  };

  /** "Retry at 3:00 PM": a one-time check-in at the reset, carrying what was asked and its files. */
  const retryAt = async (at: number) => {
    // A check-in carries words only: its files are named by where they are.
    const files = retrySource ? resendable(agent, retrySource).flatMap((f) => f.path ?? []) : [];
    try {
      await createCheckIn(agent.id, whenAt(at), retryNote(retrySource?.text ?? '', files));
      await refreshAgents();
    } catch (error) {
      showToast(formatCommandError(asCommandError(error)), 'error');
    }
  };

  const cancelEditing = useCallback(() => {
    compose({ editing: null, replying: null });
    setDraft('');
  }, [compose, setDraft]);
  const askForChanges = useStableEvent((ref: ResultRef) => {
    compose({ revising: ref });
    inputRef.current?.focus();
  });
  const retryLast = useStableEvent(retryFailed);
  const retryLater = useStableEvent(retryAt);
  const onAnswer = useStableEvent(
    async (requestId: string, allow: boolean, always?: boolean, note?: string, choice?: number) => {
      try {
        await answerApproval(agent.id, requestId, allow, always, note, choice);
        return true;
      } catch (error) {
        showToast(formatCommandError(asCommandError(error)), 'error');
        // A draft card keeps the person's words and says so.
        return false;
      }
    }
  );

  const onStop = useStableEvent(async () => {
    try {
      await stopAgent(agent.id);
    } catch (error) {
      showToast(formatCommandError(asCommandError(error)), 'error');
    }
  });
  const stopNow = useStableEvent(() => void onStop());
  const clearRevising = useCallback(() => compose({ revising: null }), [compose]);
  // A result card's own Ask for changes field sends here, revising that result.
  const sendChanges = useStableEvent((ref: ResultRef, text: string) =>
    sendText(text, false, { revises: ref })
  );
  const resultChat = useMemo(
    () => ({ versionsOf: (id: string) => versionsByResult.get(id), sendChanges }),
    [versionsByResult, sendChanges]
  );

  // The history, memoised: typing, or a status line changing, re-renders none
  // of it, and a growing reply re-renders only its own bubble.
  const rowsPaused = agent.status.state === 'idle';
  const checkIns = agent.checkIns;
  // Mid-import the bar above the composer says what's happening: the
  // working line keeps its dots and doesn't repeat it.
  const importTalking = agent.isMain && isImportInterviewActivity(agent.status.activity);
  // Our one-time note (`ChiefAnnouncement`): the Chief's chat, once the user
  // has typed there, never with the import question open or a turn running.
  const announcementPending = useAnnouncementPending(ANNOUNCEMENT.id);
  const announcing = announcementShows({
    isMain: agent.isMain,
    engineReady,
    pending: announcementPending,
    busy,
    importTalking,
    importChoice,
    messages: shown,
  });
  const activity = importTalking ? null : plainActivity(agent.status.activity);
  const work = agent.status.work;
  const history = useMemo(
    () =>
      chatRows({
        items,
        startIndex,
        arrivedAt,
        onOpenAgent,
        jumpTo,
        livePeerLines,
        drivingId,
        aliases,
        rowAgent,
        failed,
        sending,
        retry,
        queuedId,
        localIds,
        turn,
        interruptNow,
        driven,
        colorwayOf,
        onRemember: setRemembering,
        goBack,
        onGoBack,
        newestResult,
        askForChanges,
        onPreview: projectsCtx?.openProject,
        chiefScripts,
        firstShownId,
        stacked,
        needsInPanel,
        rowsPaused,
        onAnswer,
        similar,
        engine: agent.engine,
        onSignIn,
        onInstall: onInstallEngine ?? onSetUpEngine,
        retryId,
        retryLast,
        retryLater,
        checkIns,
        existing,
        liveCopyCard,
        copyAgent,
      }),
    [
      items,
      startIndex,
      chiefScripts,
      firstShownId,
      agent.engine,
      projectsCtx?.openProject,
      arrivedAt,
      existing,
      onOpenAgent,
      livePeerLines,
      similar,
      stacked,
      needsInPanel,
      jumpTo,
      drivingId,
      aliases,
      rowAgent,
      failed,
      sending,
      retry,
      queuedId,
      turn,
      interruptNow,
      driven,
      colorwayOf,
      rowsPaused,
      onAnswer,
      onSignIn,
      onInstallEngine,
      onSetUpEngine,
      retryId,
      retryLast,
      retryLater,
      checkIns,
      liveCopyCard,
      copyAgent,
      newestResult,
      askForChanges,
      goBack,
      onGoBack,
      localIds,
    ]
  );
  // A routine's runs that each gave the same short answer read as one line.
  const quietRuns = useMemo(() => quietRunGroups(items), [items]);
  const folded = useMemo(
    () =>
      foldQuietRuns(
        foldRows(history, items.slice(startIndex), rewound, chatItemIds, openFolds, toggleFold),
        quietRuns,
        startIndex,
        openFolds,
        toggleFold
      ),
    [history, items, startIndex, rewound, openFolds, toggleFold, quietRuns]
  );
  // The working line goes in after: what it's doing changes every step, and
  // must not rebuild the history around it.
  // "Setting up your team", at its place in the history (never pinned under
  // the newest line), then the working line.
  const setupRow = guardRow(
    (setupHere && setupAt >= startIndex && (
      <TeamSetupCard
        key="team-setup"
        view={setupHere}
        chief={agent.name}
        onOpenAgent={onOpenAgent}
      />
    )) ||
      null
  );
  // One line that fails to draw is one muted line, not a blank window.
  const guarded = useGuardedRows(folded);
  const withSetup = withIndicatorAt(setupAt - startIndex, guarded, setupRow);
  const workingAt = Math.max(0, queuedFrom - startIndex);
  const rows = withIndicatorAt(
    setupRow && setupAt - startIndex <= workingAt ? workingAt + 1 : workingAt,
    withSetup,
    // The working line draws what the engine reports mid-turn: in a boundary
    // like any history row, so an odd step can't take the chat down.
    indicator.mounted &&
      guardRow(
        <WorkingIndicator
          key="working"
          activity={activity}
          work={work}
          agent={rowAgent}
          bare={importTalking}
          needsOk={needsOk}
          place={
            inRoom ? (
              <RoomWorkingPlace roomId={inRoom} onOpenRoom={onOpenAgent} />
            ) : elsewhere ? (
              <span className="agent-conversations__elsewhere">in another conversation</span>
            ) : undefined
          }
          entering={indicator.entering}
          leaving={indicator.leaving}
          onExited={indicator.onExited}
        />
      )
  );

  return (
    <AccentScopeProvider scope={accentScope}>
      <ReplyContext.Provider value={replyApi}>
        <AgentGalleryProvider messages={shown} agentOf={galleryAgentOf}>
          <ResultChatProvider value={resultChat}>
            <BlockReplyContext.Provider value={blockReply}>
              <div className="agent-chat-dock" ref={dockRef}>
                <ActivityProvider value={activityPanel.api}>
                  <section
                    ref={sectionRef}
                    className="agent-chat"
                    data-color={agent.color}
                    data-colorway={agentColorway(agent)}
                    data-dropping={dropping || undefined}
                    aria-label={`Conversation with ${agent.name}`}
                    {...accentScope}
                    style={{ ...accentScope.style, ...bubbleVars }}
                    {...dropHandlers}
                  >
                    <ChatAnnouncer chatId={agent.id} messages={messages} agentName={agent.name} />

                    <AgentChatHeader
                      agent={agent}
                      viewing={viewing}
                      engineReady={engineReady}
                      compact={compact}
                      actions={actions}
                      onOpenAgent={onOpenAgent}
                      onAllTasks={() => setTasksOpen(true)}
                      onRetry={failedTurn(agent) ? () => retryLast() : undefined}
                      onReview={() =>
                        scrollRef.current
                          ?.querySelector('.agent-approval[data-status="pending"]')
                          ?.scrollIntoView({ block: 'center', behavior: scrollMotion() })
                      }
                    />
                    <RememberModal
                      key={remembering?.id ?? 'none'}
                      agent={agent}
                      message={remembering}
                      onClose={() => setRemembering(null)}
                    />

                    {/* This conversation's living page, kept current by the agent. */}
                    <ConversationPage agent={agent} conversation={viewing} />

                    {/* Focusable, so the history scrolls with the keyboard (arrows, Page Up). */}
                    <div
                      className="agent-chat__scroll"
                      ref={scrollRef}
                      onScroll={onScroll}
                      onKeyDown={typeIntoComposer}
                      tabIndex={0}
                      role="region"
                      aria-label="Messages"
                    >
                      <ImportGuideProvider value={guideLive}>
                        <div
                          className="agent-chat__messages"
                          ref={messagesRef}
                          data-fade={fadeIn || undefined}
                          data-greeting={(greetingOnly && engineReady) || undefined}
                        >
                          {/* Asked once, for an install that never answered it. On a
              first run it comes after the greeting and its starters (below),
              so the Chief speaks first. */}
                          {agent.isMain && engineReady && !greetingOnly && <ImportGuideAsk />}
                          {/* Its lines aren't in yet: quiet rows where they'll be, never
              the welcome (that is only for a chat known to be empty). */}
                          {body === 'loading' ? (
                            <ChatLoading />
                          ) : body === 'unreadable' ? (
                            <div className="agent-chat__empty" role="status">
                              <p className="agent-chat__empty-hint">
                                Couldn’t read this conversation from this Mac.
                              </p>
                              <TextButton
                                tabIndex={0}
                                onClick={() => chatKey && void loadMessages(chatKey)}
                              >
                                Try again
                              </TextButton>
                            </div>
                          ) : items.length === 0 ? (
                            <EmptyChat
                              agent={agent}
                              onEdit={() => actions.onEdit(agent)}
                              starters={
                                !engineReady ? null : agent.isMain ? (
                                  chiefStarters
                                ) : template ? (
                                  templateStarters
                                ) : (
                                  <PlainStarters onSend={sendStarter} />
                                )
                              }
                            />
                          ) : (
                            // What it said on the way, for the steps under the rows.
                            <TurnChatterContext.Provider value={chatterLines}>
                              {rows}
                            </TurnChatterContext.Provider>
                          )}
                          {/* The Chief spoke first (its stored greeting); the ways in sit
              under it until the user says something. */}
                          {/* The Chief asks where their agents are first; its starters
              are the other way in, under it. */}
                          {greetingOnly && engineReady && <ImportGuideAsk />}
                          {/* The first question is only about bringing agents over;
              the starters come once it's answered ("I'm starting fresh"
              asks what to do and puts them under that). */}
                          {((greetingOnly && importChoice !== 'undecided') || freshAsked) &&
                            engineReady &&
                            chiefStarters}
                          {/* Mogbot for Chrome: missing or not connected, and only once the
              newest turn reached for the user's Chrome; never after a plain reply. */}
                          {engineReady && !busy && reachedForChrome(shown) && <ChromeNotice />}
                          {/* Our one-time note after an update; ahead of the phone offer, which
              then waits for the next launch. */}
                          {announcing && <ChiefAnnouncement chiefId={agent.id} />}
                          {/* The phone, offered once the first thing asked for is back. */}
                          {agent.isMain &&
                            engineReady &&
                            onSetUpPhone &&
                            !busy &&
                            !announcementPending &&
                            !announcementAnsweredThisLaunch() &&
                            importChoice !== 'undecided' &&
                            importChoice !== 'bringing' &&
                            reachedFirstResult(shown) && <ChiefPhoneOffer onSetUp={onSetUpPhone} />}
                          {/* A ready-made agent the Chief just made: only "Created by" so
              far, so its own starters sit under it until the user speaks. */}
                          {templateFirstOpen && engineReady && !firstOpen && templateStarters}
                          {/* A new agent's welcome, then three things it can do now. */}
                          {firstOpen && engineReady && (
                            <AgentStarters starters={agent.starters ?? []} onSend={sendStarter} />
                          )}
                          {items.length > 0 && (
                            <FreshHint
                              agent={agent}
                              onStartFresh={() => actions.onStartFresh(agent)}
                            />
                          )}
                          {items.length === 0 && indicator.mounted && (
                            <WorkingIndicator
                              activity={activity}
                              work={agent.status.work}
                              agent={rowAgent}
                              bare={importTalking}
                              entering={indicator.entering}
                              leaving={indicator.leaving}
                              onExited={indicator.onExited}
                            />
                          )}
                        </div>
                      </ImportGuideProvider>
                    </div>

                    <div className="agent-chat__footer">
                      {jump.mounted && (
                        <IconButton
                          tabIndex={0}
                          className="agent-chat__jump"
                          data-leaving={jump.leaving || undefined}
                          onAnimationEnd={jump.leaving ? jump.onExited : undefined}
                          icon={<ArrowDownIcon size={14} />}
                          onClick={scrollToBottom}
                          aria-label="Jump to latest"
                          title="Jump to latest"
                        />
                      )}

                      <AgentChatBars
                        agent={agent}
                        engineReady={engineReady}
                        cantAsk={cantAsk}
                        busy={busy}
                        needsInPanel={needsInPanel}
                        waitingHere={waitingHereCards.length}
                        setup={setupHere}
                        dictation={dictation}
                      />

                      {engineReady ? (
                        <AgentComposer
                          agentId={agent.id}
                          agentName={agent.name}
                          inputRef={inputRef}
                          micRef={micRef}
                          dictation={composerDictation}
                          mentionSet={mentionSet}
                          staged={staged}
                          onRemoveStaged={attachments.remove}
                          onPaste={attachments.onPaste}
                          quotes={quotes}
                          onRemoveQuote={removeQuote}
                          revising={revising}
                          onClearRevising={clearRevising}
                          replying={replying}
                          onCancelReplying={() => compose({ replying: null })}
                          editing={editing?.text ?? null}
                          onCancelEditing={cancelEditing}
                          editingCode={editCode}
                          busy={busy}
                          working={working}
                          onEscape={onEscape}
                          onStop={stopNow}
                          onSend={send}
                          onPickFiles={pickFiles}
                          unfilled={unfilled}
                          lastSent={lastSent}
                        />
                      ) : (
                        <EngineMissing
                          agent={agent}
                          installed={engineInstalled}
                          onSetUp={onSetUpEngine}
                        />
                      )}
                    </div>

                    {quoting.anchor && (
                      <Button
                        size="compact"
                        className="agent-chat__quote"
                        style={{ top: quoting.anchor.top, left: quoting.anchor.left }}
                        // Keep the selection: a mousedown here would otherwise clear it.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => quoting.quote()}
                      >
                        Quote <kbd className="agent-chat__kbd">⌘L</kbd>
                      </Button>
                    )}

                    {dialogs}

                    <div className="agent-chat__drop" aria-hidden={!dropping}>
                      <div className="agent-chat__drop-label">
                        <span className="agent-chat__drop-icon">
                          <PaperclipIcon size={18} />
                        </span>
                        Drop files for {agent.name}
                      </div>
                    </div>
                  </section>
                  <TurnChatterContext.Provider value={chatterLines}>
                    <ActivityDock
                      target={activityPanel.target}
                      messages={owned}
                      chat={agent}
                      onStop={stopNow}
                      needsOk={needsOk}
                      onOpenMessage={onOpenMessage}
                      onOpenAgent={onOpenAgent}
                      onClose={activityPanel.close}
                    />
                  </TurnChatterContext.Provider>
                </ActivityProvider>
                {tasksOpen && (
                  <AgentTasksPanel
                    agentId={agent.id}
                    counts={agent.tasks}
                    onClose={() => setTasksOpen(false)}
                  />
                )}
              </div>
            </BlockReplyContext.Provider>
          </ResultChatProvider>
        </AgentGalleryProvider>
      </ReplyContext.Provider>
    </AccentScopeProvider>
  );
});

/** The rows, with `extra` (if any) slotted in before row `at`. */
function withIndicatorAt(at: number, rows: ReactNode[], extra: ReactNode): ReactNode[] {
  if (!extra) return rows;
  return [...rows.slice(0, at), extra, ...rows.slice(at)];
}
