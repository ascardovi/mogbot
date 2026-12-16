import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockInvokeResponse } from '../test/setup';
import { sessionRegistry } from '../lib/sessionRegistry';
import { PINNED_PROJECTS_ENABLED_CHANGED_EVENT } from '../lib/settings';
import { useProjectRail } from './useProjectRail';

const PINS = ['/projects/alpha', '/projects/beta'];

function renderRail() {
  return renderHook(() =>
    useProjectRail({
      currentProjectPath: null,
      handleSelectProject: vi.fn(),
      showToast: vi.fn(),
    })
  );
}

describe('useProjectRail and the "Pinned projects" setting', () => {
  beforeEach(() => {
    sessionRegistry._resetForTests();
    mockInvokeResponse('list_pinned_projects', PINS);
  });

  afterEach(() => {
    sessionRegistry._resetForTests();
  });

  it('shows no pins while the setting is off, and keeps them for when it is on', async () => {
    mockInvokeResponse('get_pinned_projects_enabled', false);
    const hook = renderRail();
    await waitFor(() => expect(hook.result.current.pinnedProjects.isLoading).toBe(false));

    expect(hook.result.current.pinsEnabled).toBe(false);
    expect(hook.result.current.pinnedProjects.rows).toEqual([]);
    expect(hook.result.current.pinnedProjects.confirmedPaths).toEqual([]);
    expect(hook.result.current.pinnedProjects.pinnedSet.size).toBe(0);
    expect(hook.result.current.pinnedProjects.hasPins).toBe(false);

    // Settings' switch (or the Chief, through followAppSettings) turns it on.
    act(() => {
      window.dispatchEvent(
        new CustomEvent<boolean>(PINNED_PROJECTS_ENABLED_CHANGED_EVENT, { detail: true })
      );
    });
    expect(hook.result.current.pinsEnabled).toBe(true);
    expect(hook.result.current.pinnedProjects.confirmedPaths).toEqual(PINS);
    expect(hook.result.current.pinnedProjects.rows.map((r) => r.projectPath)).toEqual(PINS);
  });

  it('shows the saved pins while the setting is on', async () => {
    mockInvokeResponse('get_pinned_projects_enabled', true);
    const hook = renderRail();
    await waitFor(() => expect(hook.result.current.pinsEnabled).toBe(true));
    await waitFor(() => expect(hook.result.current.pinnedProjects.confirmedPaths).toEqual(PINS));
    expect(hook.result.current.pinnedProjects.pinnedSet.has('/projects/alpha')).toBe(true);
  });
});
