/**
 * What became of an approval card, worked out once for desk and phone.
 *
 * A card's result is spread over several fields (`status`, `expiry`,
 * `setAside`, `alwaysAllowed`, `note`, `choice`, `answeredFrom`, and what kind
 * of ask it was). Each app read them in its own order, so the same card could
 * say "Stopped after step 2" on one and "Declined" on the other. Read this
 * instead of the fields: `kind` decides, `word` and `detail` say it.
 *
 * @module approvalOutcome
 */

import { answeredWords } from './answeredFrom';
import { crossoverOutcome } from './crossover';
import type { Approval } from './model';
import { skillOutcome } from './skills';

export type OutcomeKind =
  /** Still waiting on the user. */
  | 'waiting'
  | 'allowed'
  | 'denied'
  /** Nobody answered. */
  | 'expired'
  /** Closed by the app, not answered: nothing it asked for ran. */
  | 'set_aside';

export interface ApprovalOutcome {
  kind: OutcomeKind;
  /** What happened, in a word or two ("Allowed", "Stopped after step 2"). */
  word: string;
  /** The rest of the line: what it means, the note, the rule. */
  detail?: string;
  /** `detail` is a command, drawn as code where that is possible. */
  code?: boolean;
}

/** The fields that decide it: both apps' own `Approval` types have them. */
export type Answerable = Pick<Approval, 'status'> &
  Partial<
    Pick<
      Approval,
      | 'alwaysAllowed'
      | 'answeredFrom'
      | 'choice'
      | 'crossover'
      | 'expiry'
      | 'front'
      | 'note'
      | 'setAside'
      | 'skill'
    >
  > & {
    always?: { label: string; kind: string; said?: string };
    gate?: { done: number; total: number };
    handoff?: unknown;
    plan?: unknown;
    settings?: unknown;
  };

const EXPIRED = {
  moved_on: 'Expired',
  no_answer: 'No answer',
  maybe_later: 'Maybe later',
} as const;

export function approvalOutcome(card: Answerable, agentName?: string): ApprovalOutcome {
  if (card.status === 'pending') return { kind: 'waiting', word: '' };
  if (card.status === 'expired') return unanswered(card);
  const kind = card.status;
  const allowed = kind === 'allowed';
  const said = (line: string): ApprovalOutcome => {
    const cut = line.indexOf(' · ');
    return cut < 0
      ? { kind, word: line }
      : { kind, word: line.slice(0, cut), detail: line.slice(cut + 3) };
  };

  // An ask with words of its own for its two answers.
  const own =
    (card.skill && skillOutcome(card.status)) ||
    (card.crossover && crossoverOutcome(card.crossover, card.status, card.choice));
  if (own) return said(own);
  if (allowed && card.alwaysAllowed && card.always) {
    return {
      kind,
      word: card.always.said ? 'Allowed by your rule' : 'Always allowed',
      detail: card.always.label,
      ...(card.always.kind.startsWith('command') ? { code: true } : {}),
    };
  }
  if (card.front) return { kind, word: allowed ? 'Checked again' : 'Not now' };
  if (!allowed && card.note) return { kind, word: 'Declined', detail: `“${card.note}”` };
  if (card.settings && allowed) return said('Changed · from each agent’s next message');
  if (card.plan && allowed) return said('Allowed · each step runs without asking for an hour');
  if (card.handoff) {
    return said(
      allowed
        ? `Saving to memory · ${agentName ?? 'The agent'} is keeping it and briefing your agents`
        : 'Ignored · nothing was saved'
    );
  }
  if (card.gate) {
    return said(
      allowed
        ? `Going ahead · step ${card.gate.done + 1} of ${card.gate.total} is running`
        : `Stopped after step ${card.gate.done} · the rest didn’t run`
    );
  }
  const word = allowed ? 'Allowed' : 'Declined';
  if (card.choice) return { kind, word, detail: card.choice };
  return { kind, word: answeredWords(card.status, card.answeredFrom) ?? word };
}

function unanswered(card: Answerable): ApprovalOutcome {
  if (card.setAside) {
    const why = card.setAside.replace(/^Set aside:\s*/i, '');
    return {
      kind: 'set_aside',
      word: card.settings ? 'Not changed' : 'Set aside',
      detail: `${why.charAt(0).toUpperCase()}${why.slice(1)}`,
    };
  }
  return { kind: 'expired', word: card.expiry ? EXPIRED[card.expiry] : 'Not answered in time' };
}

/** The outcome in one line: "Declined · “use pnpm”". Empty while it waits. */
export const outcomeLine = ({ word, detail }: ApprovalOutcome): string =>
  detail ? `${word} · ${detail}` : word;
