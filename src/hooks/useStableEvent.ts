import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * A function whose identity never changes but always runs the latest render's
 * version, so memoised rows can take it without re-rendering.
 */
export function useStableEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
