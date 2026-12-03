import { DocsLink } from '../../routing/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shared';
import { searchResults } from '../../search';
import type { SearchCategory, SearchResult } from '../../search';
import { groupSearchItems } from './search-panel-model';
import { useSearchHistory } from './use-search-history';
import { useSearchItems } from './use-search-items';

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
  categories: readonly SearchCategory[];
  initialQuery?: string;
  onQueryChange?: (query: string) => void;
  initialCategory?: string;
  onCategoryChange?: (category: string) => void;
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

const emptyItems: SearchResult[] = [];

export function SearchPanel({
  locale,
  brandLabel,
  brandMarkURL,
  historyKey,
  messages: t,
  categories,
  initialQuery = '',
  onQueryChange,
  initialCategory = 'all',
  onCategoryChange,
  loadItems,
  close,
}: SearchPanelProps) {
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [searchState, retry] = useSearchItems(loadItems, locale);
  const items = searchState.status === 'ready' ? searchState.items : emptyItems;
  const loading = searchState.status === 'pending';
  const history = useSearchHistory(historyKey);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;

    if (element === null) {
      return;
    }
    element.showModal();
    input.current?.focus({ preventScroll: true });

    return () => element.close();
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      list.current?.scrollTo?.({ top: 0 });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [query]);
  const updateQuery = (value: string) => {
    setQuery(value);
    onQueryChange?.(value);
  };
  const updateCategory = (category: string) => {
    setSelectedCategory(category);
    onCategoryChange?.(category);
    list.current?.scrollTo?.({ top: 0 });
  };
  const matches = useMemo(() => groupSearchItems(
    searchResults(items, debounced, locale, Infinity), categories,
  ), [items, categories, debounced, locale]);
  const activeCategory = categories.some(category => category.key === selectedCategory) ? selectedCategory : 'all';
  const visibleCategories = activeCategory === 'all' ? categories : categories.filter(category => category.key === activeCategory);
  const resultCount = visibleCategories.reduce((count, category) => count + (matches.get(category.key)?.length ?? 0), 0);
  const totalCount = [...matches.values()].reduce((count, items) => count + items.length, 0);
  const placeholder = categories.length === 1 && categories[0]?.key === 'manual' ? t.manualSearchPlaceholder
    : categories.length === 1 && categories[0]?.key === 'api' ? (t.apiSearchPlaceholder ?? t.search) : t.searchPlaceholder;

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
      {history.storageError && (
        <p className="search-panel-warning" role="status">
          {t.storageError}
        </p>
      )}
      <div className="search-panel-body">
        <nav className="search-categories" aria-label={t.searchCategories ?? t.search}>
          <h3>{t.searchCategories ?? t.search}</h3>
          {categories.length > 1 && (
            <button type="button" aria-pressed={activeCategory === 'all'} onClick={() => updateCategory('all')}>
              <span>{t.all ?? 'All'}</span>
              {searchState.status === 'ready' && debounced.length >= 2 && <span>{totalCount}</span>}
            </button>
          )}
          {categories.map(category => (
            <button
              key={category.key}
              type="button"
              aria-pressed={activeCategory === category.key || categories.length === 1}
              onClick={() => updateCategory(category.key)}
            >
              <span>{category.label}</span>
              {searchState.status === 'ready' && debounced.length >= 2 && <span>{(matches.get(category.key)?.length ?? 0)}</span>}
            </button>
          ))}
        </nav>
        <div
          className="search-results"
          ref={list}
          aria-busy={debounced.length >= 2 && loading}
        >
          {debounced.length < 2 ? (
            <>
              <header className="search-history-header">
                <span>{t.history}</span>
                {history.terms.length > 0 && (
                  <button type="button" onClick={history.clear}>
                    {t.clear}
                  </button>
                )}
              </header>
              {history.terms.length === 0 ? (
                <div className="search-state">
                  <Icon name="search" />
                  <p>{t.searchHistoryEmpty}</p>
                </div>
              ) : (
                history.terms.map(term => (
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
                      onClick={() => history.remove(term)}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                ))
              )}
            </>
          ) : loading ? (
            <div className="search-state" role="status">
              <Icon name="search" />
              <p>{t.loading}</p>
            </div>
          ) : searchState.status === 'error' ? (
            <div className="search-state search-state-error" role="alert">
              <Icon name="source" />
              <strong>{t.loadError}</strong>
              <p>{searchState.error}</p>
              <button
                type="button"
                onClick={retry}
              >
                {t.retry}
                <Icon name="arrow" />
              </button>
            </div>
          ) : resultCount === 0 ? (
            <div className="search-state" role="status">
              <Icon name="search" />
              <p>{t.noResults}</p>
            </div>
          ) : (
            visibleCategories.map(category => {
              const categoryMatches = matches.get(category.key) ?? [];

              return categoryMatches.length === 0 ? null : (
                <section key={category.key} className="search-result-group">
                  <h3>
                    <span>{category.label}</span>
                    <span>{categoryMatches.length}</span>
                  </h3>
                  {categoryMatches.slice(0, 40).map(item => (
                    <DocsLink
                      to={item.url}
                      key={item.url}
                      className="search-result"
                      {...(/^(?:https?:)?\/\//iu.test(item.url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                      onClick={event => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
                        history.remember(debounced);
                        close();
                      }}
                    >
                      <span
                        className={`search-result-icon search-result-icon-${category.key}`}
                      >
                        <Icon name={category.icon ?? 'book'} />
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
