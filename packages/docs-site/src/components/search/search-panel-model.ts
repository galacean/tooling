import type { SearchCategory, SearchResult } from '../../search';

export function builtInSearchCategories(
  messages: { manual: string; api: string },
  includeManual: boolean,
  includeAPI: boolean,
): SearchCategory[] {
  const categories: SearchCategory[] = [];

  if (includeManual) {
    categories.push({ key: 'manual', label: messages.manual, icon: 'book' });
  }
  if (includeAPI) {
    categories.push({ key: 'api', label: messages.api, icon: 'source' });
  }

  return categories;
}

export function groupSearchItems(items: SearchResult[], categories: readonly SearchCategory[]): Map<string, SearchResult[]> {
  const groups = new Map(categories.map(category => [category.key, [] as SearchResult[]]));

  for (const item of items) { groups.get(item.category)?.push(item); }

  return groups;
}
