/**
 * The query part of the page's address as an external store for useSyncExternalStore, so that it can be
 * shared and the Back button returns to it. What the list works with is kept here as well: it can say more
 * than the address, where nothing private may stand, and a browser refuses to change the address too often,
 * for example while a key is held down.
 */
let kept = "";
/** What the address held when it was last read or written. If it holds something else now, somebody navigated. */
let seen = "";

const listeners = new Set<() => void>();

export function currentQuery(): string {
  if (location.search !== seen) kept = seen = location.search;
  return kept;
}

/** Keeps `query` for this page and puts `shareable`, which must hold nothing private, into the address. */
export function replaceQuery(query: string, shareable = query): void {
  kept = query;
  try {
    history.replaceState(null, "", location.pathname + shareable);
  } catch {
    // The next change, or leaving the field, writes it again.
  }
  seen = location.search;
  tellListeners();
}

export function tellListeners(): void {
  for (const listener of listeners) listener();
}

export function subscribeToQuery(listener: () => void): () => void {
  listeners.add(listener);
  addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    removeEventListener("popstate", listener);
    // A later visit starts from the address, not from what was typed on this one.
    if (listeners.size === 0) kept = seen;
  };
}
