/**
 * The quiet "Plain" beside a plain agent's name in its chat header: neutral
 * text, never the accent, with what it means on hover.
 *
 * @module components/agents/PlainAgentTag
 */

import { PLAIN_COPY } from '../../lib/plainAgent';

export function PlainAgentTag() {
  return (
    <span className="agent-chat__plain-tag" title={PLAIN_COPY.tagTitle}>
      {PLAIN_COPY.tag}
    </span>
  );
}
