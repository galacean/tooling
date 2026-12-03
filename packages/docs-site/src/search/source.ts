import { isDocsTarget } from '../routing/targets';
import type { DocsTarget, ManualTarget, APITarget } from '../routing/targets';
import { loadJSON } from '../data/load-resource';
import { withTrailingSlash } from '../config/urls';
import { isRecord } from '../data/typedoc-project';
import { isSearchCategoryKey } from './categories';
import type { DocsRoutes } from '../routing/paths';

export interface SearchPageTarget {
  kind: 'page';
  locale: string;
  slug: string | null;
  query?: Record<string, string>;
  anchor?: string;
}

export type SearchTarget = DocsTarget | SearchPageTarget | { kind: 'external'; locale: string; url: string };

export function isSearchTarget(value: unknown): value is SearchTarget {
  if (isDocsTarget(value)) { return true; }
  if (!isRecord(value) || typeof value['locale'] !== 'string') { return false; }
  if (value.kind === 'external') {
    if (typeof value['url'] !== 'string') { return false; }
    try {
      return ['https:', 'http:'].includes(new URL(value['url']).protocol);
    } catch { return false; }
  }

  return value.kind === 'page' &&
    (value['slug'] === null || typeof value['slug'] === 'string' && /^[\w-]+$/u.test(value['slug'])) &&
    (value['anchor'] === undefined || typeof value['anchor'] === 'string') &&
    (value['query'] === undefined || isRecord(value['query']) && Object.values(value['query']).every(item => typeof item === 'string'));
}

export function searchPageHref(routes: DocsRoutes, target: SearchPageTarget): string {
  const query = Object.entries(target.query ?? {}).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');

  return routes.path(target.locale, target.slug === null ? [] : [target.slug],
    query === '' ? '' : `?${query}`, target.anchor === undefined || target.anchor === '' ? '' : `#${encodeURIComponent(target.anchor)}`);
}

export interface SearchResult {
  category: string;
  name: string;
  summary: string;
  keywords: string;
  pinyin?: string;
  pinyinInitials?: string;
  sourceLocale: string;
  url: string;
  pkg?: string;
  version?: string;
  kind?: number;
}

export type SearchRecord = Omit<SearchResult, 'url'> & { target: SearchTarget };

export function parseSearch(
  value: unknown,
  locales: readonly string[],
): SearchRecord[] {
  if (
    !Array.isArray(locales) ||
    locales.some(locale => typeof locale !== 'string')
  ) {
    throw new Error('Invalid configured locales');
  }
  const valid =
    Array.isArray(value) &&
    value.every(
      item =>
        isRecord(item) &&
        isSearchCategoryKey(item.category) &&
        typeof item.name === 'string' &&
        typeof item.summary === 'string' &&
        typeof item.keywords === 'string' &&
        (item['pinyin'] === undefined ||
          typeof item['pinyin'] === 'string') &&
        (item['pinyinInitials'] === undefined ||
          typeof item['pinyinInitials'] === 'string') &&
        isSearchTarget(item.target) &&
        locales.includes(item.target.locale) &&
        (item.category !== 'manual' || item.target.kind === 'manual') &&
        (item.category !== 'api' || ['api', 'package', 'symbol'].includes(item.target.kind)) &&
        locales.includes(String(item.sourceLocale)),
    );

  if (!valid) {
    throw new Error('Invalid search index');
  }

  return value as SearchRecord[];
}

interface SearchLinks {
  manual?: (target: ManualTarget) => string;
  api?: (target: APITarget) => string;
  page?: (target: SearchPageTarget) => string;
}

export function resolveSearchItems(records: SearchRecord[], links: SearchLinks): SearchResult[] {
  return records.flatMap(({ target, ...item }) => {
    const url = target.kind === 'external' ? target.url
      : target.kind === 'page' ? links.page?.(target)
        : target.kind === 'manual' ? links.manual?.(target) : links.api?.(target);

    return url === undefined ? [] : [{ ...item, url }];
  });
}

export function createDocsSearch({
  baseURL,
  locales,
  ...links
}: SearchLinks & { baseURL: string; locales: readonly string[] }) {
  const base = withTrailingSlash(baseURL);

  return async (locale: string) => {
    const data = await loadJSON(`${base}data/search/${encodeURIComponent(locale)}.json`);

    return resolveSearchItems(parseSearch(data, locales), links);
  };
}
