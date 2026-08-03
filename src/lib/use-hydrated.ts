"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False during the server render and the first client render, true afterwards.
 *
 * For anything that can only be known in the browser — the current time, the
 * page's origin — this is the safe way to reach it: both renders agree, so
 * hydration matches, and the real value arrives on the next paint. Unlike a
 * `useState` + `useEffect` pair it stays pure during render.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
