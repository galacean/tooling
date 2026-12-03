import type { IconName } from '../components/shared/icon';
import { isIconName } from '../components/shared/icon';
import { isRecord } from '../data/typedoc-project';

/** Custom categories supplement the enabled manual and API categories. */
export interface SearchCategoryDeclaration<TLocale extends string = string, TIcon extends string = IconName> {
  key: string;
  title: Readonly<Record<TLocale, string>>;
  icon?: TIcon;
  /** Site page whose search entry points should select this category. */
  page?: string;
}

export interface SearchCategory {
  key: string;
  label: string;
  icon?: IconName;
}

export function isSearchCategoryKey(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z\d-]*$/u.test(value) && value !== 'all';
}

export function parseSearchCategories(value: unknown, locales: readonly string[]): SearchCategoryDeclaration[] {
  const keys = new Set(['manual', 'api']);
  const pages = new Set<string>();

  const valid = Array.isArray(value) && value.every(category => {
    if (!isRecord(category)) { return false; }
    const { key, title, icon, page } = category;
    const validTitles = isRecord(title) && locales.every(locale => {
      const label = title[locale];

      return typeof label === 'string' && label.trim() !== '';
    });

    if (!isSearchCategoryKey(key) || keys.has(key) || !validTitles ||
      icon !== undefined && !isIconName(icon) ||
      page !== undefined && (typeof page !== 'string' || !/^[\w-]+$/u.test(page) || pages.has(page))) {
      return false;
    }
    keys.add(key);
    if (typeof page === 'string') { pages.add(page); }

    return true;
  });

  if (!valid) { throw new Error('Invalid custom search categories (keys, localized titles, icons or page bindings)'); }

  return value as SearchCategoryDeclaration[];
}
