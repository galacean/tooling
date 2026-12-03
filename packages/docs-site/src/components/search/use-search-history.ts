import { useState } from 'react';
import { createPreferenceStorage } from '../../preferences';

const storage = createPreferenceStorage();
const historyLimit = 12;

function readHistory(key: string) {
  const empty = { key, terms: [] as string[], storageError: false };

  if (typeof window === 'undefined') {
    return empty;
  }
  const { value, failed } = storage.read(key);

  try {
    const stored: unknown = JSON.parse(value ?? '[]');

    if (Array.isArray(stored) && stored.every((term: unknown) => typeof term === 'string')) {
      return { key, terms: stored.filter(term => term.length >= 2).slice(0, historyLimit), storageError: failed };
    }
  } catch {
    // A malformed entry uses the same warning as an unavailable store.
  }

  return { ...empty, storageError: true };
}

export function useSearchHistory(key: string) {
  const [state, setState] = useState(() => readHistory(key));

  if (state.key !== key) {
    setState(readHistory(key));
  }

  function save(terms: string[]) {
    const stored = storage.write(key, JSON.stringify(terms));

    setState({ key, terms, storageError: !stored });
  }

  return {
    terms: state.terms,
    storageError: state.storageError,
    clear: () => save([]),
    remove: (term: string) => save(state.terms.filter(value => value !== term)),
    remember: (term: string) => save([term, ...state.terms.filter(value => value !== term)].slice(0, historyLimit)),
  };
}
