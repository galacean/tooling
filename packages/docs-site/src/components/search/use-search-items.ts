import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { SearchResult } from '../../search';

type SearchLoader = (locale: string) => Promise<SearchResult[]>;
type SearchState =
  | { status: 'pending' }
  | { status: 'ready'; items: SearchResult[] }
  | { status: 'error'; error: string };

function createSearchResource(loadItems: SearchLoader, locale: string) {
  let state: SearchState = { status: 'pending' };
  let pending = false;
  const listeners = new Set<() => void>();
  const publish = (next: SearchState) => {
    state = next;
    for (const listener of listeners) { listener(); }
  };
  const load = () => {
    if (pending || state.status === 'ready') { return; }
    pending = true;
    if (state.status !== 'pending') { publish({ status: 'pending' }); }
    void Promise.resolve().then(() => loadItems(locale)).then(
      items => { pending = false; publish({ status: 'ready', items }); },
      (reason: unknown) => {
        pending = false;
        publish({ status: 'error', error: reason instanceof Error ? reason.message : String(reason) });
      },
    );
  };

  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => { listeners.delete(listener); };
    },
    load,
  };
}

// Keep resolved indexes and in-flight requests across dialog mounts. A new loader
// represents a new source configuration; locale indexes remain independent.
const resources = new WeakMap<SearchLoader, Map<string, ReturnType<typeof createSearchResource>>>();

export function useSearchItems(loadItems: SearchLoader, locale: string) {
  const resource = useMemo(() => {
    let locales = resources.get(loadItems);

    if (locales === undefined) {
      locales = new Map();
      resources.set(loadItems, locales);
    }
    let resource = locales.get(locale);

    if (resource === undefined) {
      resource = createSearchResource(loadItems, locale);
      locales.set(locale, resource);
    }

    return resource;
  }, [loadItems, locale]);
  const state = useSyncExternalStore(resource.subscribe, resource.getSnapshot, resource.getSnapshot);

  useEffect(() => { resource.load(); }, [resource]);

  return [state, resource.load] as const;
}
