/**
 * The foot's create actions: New agent, then New folder always in sight (it
 * opens the folder name field in the list). Rooms were removed: no New room.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const groups = vi.hoisted(() => ({ setGroupMode: vi.fn(), startNamingGroup: vi.fn() }));
vi.mock('../../lib/agentGroups', async (orig) => ({
  ...(await orig<typeof import('../../lib/agentGroups')>()),
  ...groups,
}));

import { AgentsSidebarActions } from './AgentsSidebar';

describe('AgentsSidebarActions', () => {
  it('shows New folder, and opens the name field', () => {
    render(<AgentsSidebarActions onNew={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'New room' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    expect(groups.setGroupMode).toHaveBeenCalledWith('custom');
    expect(groups.startNamingGroup).toHaveBeenCalledWith();
  });
});
