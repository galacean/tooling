import { DocsLink } from '../../routing/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shared';
import { searchResults } from '../../search';
import type { SearchResult } from '../../search';
import {
  filterSearchItems,
  getSearchCategories,
  getVisibleSearchCategories,
  groupSearchItems,
} from './search-panel-model';

export interface SearchPanelMessages {
  search: string;
  close: string;
  searchPlaceholder: string;
  manualSearchPlaceholder: string;
  apiSearchPlaceholder?: string;
  storageError: string;
  loading: string;
  loadError: string;
  retry: string;
  history: string;
  clear: string;
  searchHistoryEmpty: string;
  noResults: string;
  delete: string;
  original: string;
  api: string;
  manual: string;
  searchCategories?: string;
  all?: string;
}

export interface SearchPanelProps {
  locale: string;
  brandLabel: string;
  brandMarkURL: string;
  historyKey: string;
  messages: SearchPanelMessages;
  includeAPI?: boolean;
  includeManual?: boolean;
  initialQuery?: string;
  onQueryChange?: (query: string) => void;
  initialCategory?: 'all' | 'manual' | 'api';
  onCategoryChange?: (category: 'all' | 'manual' | 'api') => void;
  loadItems: (locale: string) => Promise<SearchResult[]>;
  close: () => void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const offset = text.toLowerCase().indexOf(query.toLowerCase());

  return offset < 0 || query === '' ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, offset)}
      <mark>{text.slice(offset, offset + query.length)}</mark>
      {text.slice(offset + query.length)}
    </>
  );
}

export function SearchPanel({
  locale,
  brandLabel,
  brandMarkURL,
  historyKey,
  messages: t,
  includeAPI = true,
  includeManual = true,
  initialQuery = '',
  onQueryChange,
  initialCategory = 'all',
  onCategoryChange,
  loadItems,
  close,
}: SearchPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [items, setItems] = useState<SearchResult[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem(historyKey) ?? '[]',
      );

      if (
        !Array.isArray(stored) ||
        !stored.every((item: unknown) => typeof item === 'string')
      ) {
        throw new Error('Invalid search history');
      }
      setHistory(
        stored.filter((item: string) => item.length >= 2).slice(0, 12),
      );
      setStorageError(false);
    } catch {
      setHistory([]);
      setStorageError(true);
    }
  }, [historyKey]);
  useEffect(() => {
    let cancelled = false;

    setError('');
    setLoading(true);
    void (async () => {
      const results = await loadItems(locale);

      if (!cancelled) {
        setItems(filterSearchItems(results, includeAPI, includeManual));
      }
    })()
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [locale, attempt, loadItems, includeAPI, includeManual]);
  useEffect(() => {
    const element = dialog.current;

    if (element === null) {
      return;
    }
    element.showModal();
    input.current?.focus();

    return () => element.close();
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      list.current?.scrollTo?.({ top: 0 });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [query]);
  const saveHistory = (values: string[]) => {
    setHistory(values);
    try {
      localStorage.setItem(historyKey, JSON.stringify(values));
    } catch {
      setStorageError(true);
    }
  };
  const updateQuery = (value: string) => {
    setQuery(value);
    onQueryChange?.(value);
  };
  const updateCategory = (category: 'all' | 'manual' | 'api') => {
    setSelectedCategory(category);
    onCategoryChange?.(category);
    list.current?.scrollTo?.({ top: 0 });
  };
  const categoryItems = useMemo(() => groupSearchItems(items), [items]);
  const categories = getSearchCategories(includeAPI, includeManual);
  const matches = useMemo(() => ({
    manual: searchResults(categoryItems.manual, debounced, locale, Infinity),
    api: searchResults(categoryItems.api, debounced, locale, Infinity),
  }), [categoryItems, debounced, locale]);
  const visibleCategories = getVisibleSearchCategories(
    selectedCategory,
    categories,
  );
  const resultCount = visibleCategories.reduce((count, category) => count + matches[category].length, 0);
  const placeholder = includeManual
    ? (includeAPI ? t.searchPlaceholder : t.manualSearchPlaceholder)
    : (t.apiSearchPlaceholder ?? t.search);

  return (
    <dialog
      ref={dialog}
      className="search-panel"
      aria-labelledby="search-panel-title"
      onCancel={event => {
        event.preventDefault();
        close();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <header className="search-panel-header">
        <div className="search-panel-heading">
          <img src={brandMarkURL} alt="" aria-hidden="true" />
          <div>
            <span className="search-panel-eyebrow">
              {brandLabel.toUpperCase()} / {locale.toUpperCase()}
            </span>
            <h2 id="search-panel-title">{t.search}</h2>
          </div>
        </div>
        <button
          type="button"
          className="docs-icon-action"
          aria-label={t.close}
          title={t.close}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      <label className="search-panel-input">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={query}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={event => updateQuery(event.target.value)}
        />
      </label>
      {storageError && (
        <p className="search-panel-warning" role="status">
          {t.storageError}
        </p>
      )}
      <div className="search-panel-body">
        <nav className="search-categories" aria-label={t.searchCategories ?? t.search}>
          <h3>{t.searchCategories ?? t.search}</h3>
          {categories.length > 1 && (
            <button type="button" aria-pressed={selectedCategory === 'all'} onClick={() => updateCategory('all')}>
              <span>{t.all ?? 'All'}</span>
              {!loading && error === '' && debounced.length >= 2 && <span>{matches.manual.length + matches.api.length}</span>}
            </button>
          )}
          {categories.map(category => (
            <button
              key={category}
              type="button"
              aria-pressed={selectedCategory === category || categories.length === 1}
              onClick={() => updateCategory(category)}
            >
              <span>{category === 'api' ? t.api : t.manual}</span>
              {!loading && error === '' && debounced.length >= 2 && <span>{matches[category].length}</span>}
            </button>
          ))}
        </nav>
        <div
          className="search-results"
          ref={list}
          aria-busy={loading}
        >
          {loading ? (
            <div className="search-state" role="status">
              <Icon name="search" />
              <p>{t.loading}</p>
            </div>
          ) : error !== '' ? (
            <div className="search-state search-state-error" role="alert">
              <Icon name="source" />
              <strong>{t.loadError}</strong>
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setAttempt(value => value + 1)}
              >
                {t.retry}
                <Icon name="arrow" />
              </button>
            </div>
          ) : debounced.length < 2 ? (
            <>
              <header className="search-history-header">
                <span>{t.history}</span>
                {history.length > 0 && (
                  <button type="button" onClick={() => saveHistory([])}>
                    {t.clear}
                  </button>
                )}
              </header>
              {history.length === 0 ? (
                <div className="search-state">
                  <Icon name="search" />
                  <p>{t.searchHistoryEmpty}</p>
                </div>
              ) : (
                history.map(term => (
                  <div key={term} className="search-history-row">
                    <button type="button" onClick={() => updateQuery(term)}>
                      <Icon name="search" />
                      <span>{term}</span>
                      <Icon name="arrow" />
                    </button>
                    <button
                      type="button"
                      className="docs-icon-action"
                      aria-label={`${t.delete} ${term}`}
                      title={`${t.delete} ${term}`}
                      onClick={() =>
                        saveHistory(history.filter(value => value !== term))
                      }
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                ))
              )}
            </>
          ) : resultCount === 0 ? (
            <div className="search-state" role="status">
              <Icon name="search" />
              <p>{t.noResults}</p>
            </div>
          ) : (
            visibleCategories.map(category => {
              const categoryMatches = matches[category];

              return categoryMatches.length === 0 ? null : (
                <section key={category} className="search-result-group">
                  <h3>
                    <span>{category === 'api' ? t.api : t.manual}</span>
                    <span>{categoryMatches.length}</span>
                  </h3>
                  {categoryMatches.slice(0, 40).map(item => (
                    <DocsLink
                      to={item.url}
                      key={item.url}
                      className="search-result"
                      onClick={event => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
                        saveHistory(
                          [
                            debounced,
                            ...history.filter(term => term !== debounced),
                          ].slice(0, 12),
                        );
                        close();
                      }}
                    >
                      <span
                        className={`search-result-icon search-result-icon-${category}`}
                      >
                        <Icon name={category === 'api' ? 'source' : 'book'} />
                      </span>
                      <span className="search-result-content">
                        <strong>
                          <Highlight text={item.name} query={debounced} />
                        </strong>
                        {(item.pkg !== undefined ||
                          item.version !== undefined) && (
                          <small className="search-result-meta">
                            {[item.pkg, item.version]
                              .filter(value => value !== undefined)
                              .join(' / ')}
                          </small>
                        )}
                        <span className="search-result-summary">
                          <Highlight text={item.summary} query={debounced} />
                        </span>
                        {item.sourceLocale !== locale && (
                          <small className="search-result-meta">
                            {t.original}: {item.sourceLocale}
                          </small>
                        )}
                      </span>
                      <Icon name="arrow" className="search-result-arrow" />
                    </DocsLink>
                  ))}
                </section>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
