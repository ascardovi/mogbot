/**
 * Who is on the team, as the chat's lines read it: which agents exist, which
 * are visible, and each one's key colourway. Keyed by plain strings, so a
 * status event elsewhere doesn't rebuild the history.
 *
 * @module components/agents/useTeamLookup
 */

import { useMemo } from 'react';
import { agentColorway } from '../../lib/agents';
import { useAgentsSelector } from '../../lib/agentsStore';

export function useTeamLookup() {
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
  return { existing, visible, colorwayOf };
}
