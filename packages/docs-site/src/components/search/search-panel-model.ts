import type { SearchResult } from '../../search';

export type SearchCategory = 'manual' | 'api';
export type SearchCategorySelection = 'all' | SearchCategory;

export function filterSearchItems(
  items: SearchResult[],
  includeAPI: boolean,
  includeManual: boolean,
): SearchResult[] {
  if (includeAPI && includeManual) {
    return items;
  }

  return items.filter(
    item => item.category === 'api' ? includeAPI : includeManual,
  );
}

export function getSearchCategories(
  includeAPI: boolean,
  includeManual: boolean,
): SearchCategory[] {
  return (['manual', 'api'] as const).filter(
    category => category === 'manual' ? includeManual : includeAPI,
  );
}

export function getVisibleSearchCategories(
  selectedCategory: SearchCategorySelection,
  categories: SearchCategory[],
): SearchCategory[] {
  if (
    selectedCategory === 'all' ||
    !categories.includes(selectedCategory)
  ) {
    return categories;
  }

  return categories.filter(category => category === selectedCategory);
}

export function groupSearchItems(
  items: SearchResult[],
): Record<SearchCategory, SearchResult[]> {
  return {
    manual: items.filter(item => item.category === 'manual'),
    api: items.filter(item => item.category === 'api'),
  };
}
