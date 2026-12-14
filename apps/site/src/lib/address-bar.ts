/**
 * The query part of the page's address as an external store for useSyncExternalStore, so that it can be
 * shared and the Back button returns to it. Browsers refuse to change the address too often, for example
 * while a key is held down, so the last wanted query is kept here as well.
 */
let wanted = "";
/** What the address held when it was last read or written. If it holds something else now, somebody navigated. */
let seen = "";

const listeners = new Set<() => void>();

export function currentQuery(): string {
  if (location.search !== seen) wanted = seen = location.search;
  return wanted;
}

export function replaceQuery(query: string): void {
  wanted = query;
  try {
    history.replaceState(null, "", location.pathname + query);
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
  };
}
