/**
 * A plain agent: one that runs the way its engine does on its own (its own
 * task list and helpers, a short briefing, no team messages, no app nudges).
 * Made from ⌘K → "New plain agent"; the backend fills in its engine and model
 * from the user's defaults.
 *
 * @module lib/plainAgent
 */

import {
  freshColorway,
  iconFor,
  keyLookFor,
  legacyColorFor,
} from '../../packages/companion-protocol/src/agentKeys';
import { createAgent, type Agent } from './agents';

export const PLAIN_COPY = {
  name: 'Plain',
  role: 'Works the way its engine does on its own.',
  tag: 'Plain',
  tagTitle:
    'Runs the way its engine does on its own: its own task list and helpers, a short briefing, no team messages.',
} as const;

/** "Plain", or "Plain 2", "Plain 3", … when that name is taken (case ignored). */
export function plainAgentName(taken: Iterable<string>): string {
  const names = new Set(Array.from(taken, (n) => n.trim().toLowerCase()));
  const base = PLAIN_COPY.name;
  if (!names.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

/** Create a plain agent beside `existing`; returns what the backend made. */
export function createPlainAgent(existing: readonly Agent[]) {
  const name = plainAgentName(existing.map((a) => a.name));
  const colorway = freshColorway(existing.map((a) => keyLookFor(a).colorway));
  return createAgent({
    name,
    role: PLAIN_COPY.role,
    color: legacyColorFor(colorway),
    colorway,
    icon: iconFor(name, PLAIN_COPY.role),
    plain: true,
  });
}
