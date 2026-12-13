import { useEffect, useState } from 'react';

import {
  PINNED_PROJECTS_DEFAULT,
  PINNED_PROJECTS_ENABLED_CHANGED_EVENT,
  getPinnedProjectsEnabled,
} from '../lib/settings';

/**
 * Mirrors the persisted "Pinned projects" setting (Settings → Projects) into
 * React state. Off: the sidebar has no Pinned group, project menus offer no
 * pin/unpin, and ⌘1…⌘9 lead only to active projects. The saved pins are kept
 * either way, so turning it back on brings them back.
 *
 * Settings' switch and a change from chat (`followAppSettings`) both
 * broadcast PINNED_PROJECTS_ENABLED_CHANGED_EVENT, hence the listener.
 */
export function usePinnedProjectsEnabled(): boolean {
  const [enabled, setEnabled] = useState(PINNED_PROJECTS_DEFAULT);

  useEffect(() => {
    let cancelled = false;
    void getPinnedProjectsEnabled().then((value) => {
      if (!cancelled) setEnabled(value);
    });
    const handleChanged = (event: Event) => {
      setEnabled((event as CustomEvent<boolean>).detail);
    };
    window.addEventListener(PINNED_PROJECTS_ENABLED_CHANGED_EVENT, handleChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(PINNED_PROJECTS_ENABLED_CHANGED_EVENT, handleChanged);
    };
  }, []);

  return enabled;
}
