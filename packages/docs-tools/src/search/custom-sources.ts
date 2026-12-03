import { parseSearch } from '@galacean/docs-site';
import type { SearchRecord } from '@galacean/docs-site';
import type { ResolvedDocsBuildConfig } from '../config/types';
import { assertNoSymlinkPath } from '../path-validation';
import { readJSON } from '../read-json';

export async function readCustomSearchSources(config: ResolvedDocsBuildConfig) {
  const recordsByLocale = new Map<string, SearchRecord[]>();
  const internalPages = new Set(config.pages?.filter(page => page.external === undefined).map(page => page.slug));
  const categories = new Set([
    ...(config.manualConfigured === false ? [] : ['manual']),
    ...(config.apiConfigured === false ? [] : ['api']),
    ...(config.search?.categories ?? []).map(category => category.key),
  ]);

  for (const source of config.search?.sources ?? []) {
    await assertNoSymlinkPath(config.repositoryRoot, source);
    const records = parseSearch(await readJSON(source), config.locales);

    for (const record of records) {
      const { target, category } = record;

      if (!categories.has(category)) {
        throw new Error(`Undeclared search category in ${source}: ${category}`);
      }
      if (target.kind === 'page' && !internalPages.has(target.slug)) {
        throw new Error(`Search target has no declared site page: ${JSON.stringify(target)}`);
      }
      const group = recordsByLocale.get(target.locale);

      if (group === undefined) {
        recordsByLocale.set(target.locale, [record]);
      } else {
        group.push(record);
      }
    }
  }

  return recordsByLocale;
}
