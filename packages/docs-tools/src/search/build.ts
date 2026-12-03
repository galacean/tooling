import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { convert } from 'html-to-text';
import { pinyin } from 'pinyin-pro';
import {
  indexReflections,
  isRecord,
  parseAPIManifest,
  parseProject,
} from '@galacean/docs-site';
import type { APIManifest, SearchRecord } from '@galacean/docs-site';
import { readCustomSearchSources } from './custom-sources';
import { getErrorCode } from '../fs-errors';
import { assertNoSymlinkPath, isSafePathSegment } from '../path-validation';
import type { ResolvedDocsBuildConfig } from '../config/types';
import { readJSON } from '../api/read-json';
import { readAPISnapshot } from '../api/snapshot-reference';
import { isManualNavigation } from '../manual/navigation';
import type { ManualNavigationItem } from '../manual/navigation';
import { hasPackageReadme, readPackageReadme } from '../package-readmes/read';

function typeKeywords(value: unknown): string[] {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' ? [value] : [];
  }

  return Object.values(value).flatMap(typeKeywords);
}

function searchableMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/gu, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/gu, '$1')
    .replace(/[#>*`~_]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function pinyinFields(value: string, locale: string): {
  pinyin?: string;
  pinyinInitials?: string;
} {
  if (new Intl.Locale(locale).language !== 'zh' || !/\p{Script=Han}/u.test(value)) {
    return {};
  }

  const characters = Array.from(value);
  const syllables = pinyin(value, { toneType: 'none', type: 'array' }).map(
    syllable => syllable.toLowerCase(),
  );

  return {
    pinyin: syllables.join('').replace(/[^a-z]/gu, ''),
    pinyinInitials: syllables
      .filter((_, index) => /\p{Script=Han}/u.test(characters[index] ?? ''))
      .map(syllable => syllable[0] ?? '')
      .join(''),
  };
}

function commentText(
  reflection: Record<string, unknown>,
  sourceLocale: string,
) {
  let comment = reflection['comment'];

  if (!isRecord(comment)) {
    const signatures = reflection['signatures'];
    const first: unknown = Array.isArray(signatures)
      ? (signatures[0] as unknown)
      : undefined;

    comment = isRecord(first) ? first['comment'] : undefined;
  }
  const summary =
    isRecord(comment) && Array.isArray(comment['summary'])
      ? comment['summary']
          .filter(isRecord)
          .map(part => (typeof part['text'] === 'string' ? part['text'] : ''))
          .join('')
      : '';

  return {
    summary,
    sourceLocale:
      isRecord(comment) && typeof comment['sourceLocale'] === 'string'
        ? comment['sourceLocale']
        : sourceLocale,
  };
}

async function buildAPIResults(
  config: ResolvedDocsBuildConfig,
  manifest: APIManifest,
  locale: string,
): Promise<SearchRecord[]> {
  const dataRoot = path.dirname(config.apiDirectory);
  const results: SearchRecord[] = [];

  for (const pkg of manifest.packages) {
    if (!isSafePathSegment(pkg.key)) {
      throw new Error(`Unsafe API package key in manifest: ${pkg.key}`);
    }
    const snapshotPath = pkg.current.json[locale];

    if (snapshotPath === undefined) {
      throw new Error(
        `Missing current API snapshot path: ${pkg.key}/${locale}`,
      );
    }
    const snapshot: unknown = (
      await readAPISnapshot(
        path.resolve(dataRoot, snapshotPath),
        dataRoot,
        config.repositoryRoot,
      )
    ).value;

    if (!isRecord(snapshot) || snapshot['locale'] !== locale) {
      throw new Error(`Invalid current API snapshot: ${pkg.key}/${locale}`);
    }
    const project = parseProject<Record<string, unknown>>(
      snapshot,
      candidate =>
        typeof candidate === 'string' && config.locales.includes(candidate),
    );
    const reflections = indexReflections(project);

    for (const entry of pkg.current.entries) {
      for (const symbol of entry.symbols) {
        const reflection = reflections.get(symbol.id);

        if (!isRecord(reflection)) {
          throw new Error(
            `Missing API reflection: ${pkg.key}/${symbol.name}/${locale}`,
          );
        }
        const add = (
          name: string,
          target: Record<string, unknown>,
          hash = '',
        ) => {
          const comment = commentText(target, config.sourceLocale);

          results.push({
            category: 'api',
            name,
            pkg: pkg.name,
            version: 'current',
            kind: Number(target['kind']),
            summary: comment.summary,
            sourceLocale: comment.sourceLocale,
            keywords: typeKeywords(target['type']).join(' '),
            target: { kind: 'symbol', locale, packageKey: pkg.key, version: 'current', entryKey: entry.key, symbol: symbol.name, ...(hash ? { anchor: hash } : {}) },
          });
        };

        add(symbol.name, reflection);
        const members = reflection['children'];

        if (Array.isArray(members)) {
          for (const member of members) {
            if (isRecord(member) && typeof member['name'] === 'string') {
              add(
                member['name'],
                member,
                member['name'],
              );
            }
          }
        }
      }
    }
  }

  return results;
}

async function buildReadmeResults(
  config: ResolvedDocsBuildConfig,
  manifest: APIManifest,
  locale: string,
): Promise<SearchRecord[]> {
  const results: SearchRecord[] = [];

  for (const pkg of manifest.packages) {
    if (!isSafePathSegment(pkg.key)) {
      throw new Error(`Unsafe API package key in manifest: ${pkg.key}`);
    }
    if (!hasPackageReadme(config, pkg.key)) {
      continue;
    }
    const { text: readme, sourceLocale } = await readPackageReadme(
      config,
      pkg.key,
      locale,
    );
    const title = /^# (.+)$/mu.exec(readme)?.[1];

    if (title === undefined || readme.trim() === '') {
      throw new Error(`Missing package README content: ${pkg.key}/${locale}`);
    }
    results.push({
      category: 'api',
      name: pkg.name,
      pkg: pkg.name,
      summary: searchableMarkdown(readme).slice(0, 250),
      keywords: readme,
      sourceLocale,
      target: { kind: 'package', locale, packageKey: pkg.key },
    });
  }

  return results;
}

async function buildManualResults(
  config: ResolvedDocsBuildConfig,
  navigation: ManualNavigationItem[],
  locale: string,
): Promise<SearchRecord[]> {
  const manualRoot = config.manualDirectory;
  const results: SearchRecord[] = [];

  for (const manual of navigation) {
    const format = manual.format?.[locale] ?? 'markdown';
    const extension = format === 'html' ? 'html' : 'md';
    const contentPath = path.join(
      manualRoot,
      locale,
      `${manual.slug}.${extension}`,
    );

    await assertNoSymlinkPath(config.repositoryRoot, contentPath);
    const content = await readFile(contentPath, 'utf8');
    const searchableText =
      format === 'html'
        ? convert(content, { wordwrap: false })
        : searchableMarkdown(content);
    const title =
      format === 'html'
        ? manual.title[locale]
        : /^# (.+)$/mu.exec(content)?.[1];

    if (
      title === undefined ||
      title.trim() === '' ||
      searchableText.trim() === ''
    ) {
      throw new Error(`Missing manual content: ${locale}/${manual.slug}`);
    }
    results.push({
      category: 'manual',
      name: title,
      summary: searchableText.slice(0, 250),
      keywords: searchableText,
      sourceLocale: manual.contentLocales?.[locale] ?? locale,
      target: { kind: 'manual', locale, slug: manual.slug },
    });
  }

  return results;
}

export async function buildSearchIndexes(
  config: ResolvedDocsBuildConfig,
): Promise<Record<string, number>> {
  const dataRoot = path.dirname(
    config.apiConfigured === false
      ? config.manualDirectory
      : config.apiDirectory,
  );
  const manifestPath = path.join(config.apiDirectory, 'manifest.json');
  const navigationPath = path.join(config.manualDirectory, 'navigation.json');

  await assertNoSymlinkPath(config.repositoryRoot, navigationPath);
  let manifest: APIManifest | undefined;

  if (config.apiConfigured !== false) {
    await assertNoSymlinkPath(config.repositoryRoot, manifestPath);
    try {
      manifest = parseAPIManifest(await readJSON(manifestPath));
    } catch (error) {
      if (getErrorCode(error) !== 'ENOENT' || config.apiPackages !== undefined) {
        throw error;
      }
    }
  }
  const navigationValue: unknown =
    config.manualConfigured === false ? [] : await readJSON(navigationPath);

  if (!isManualNavigation(navigationValue)) {
    throw new Error('Invalid manual navigation');
  }
  const outputDirectory = path.join(dataRoot, 'search');
  const counts: Record<string, number> = {};
  const customResults = await readCustomSearchSources(config);

  await assertNoSymlinkPath(config.repositoryRoot, outputDirectory);
  await mkdir(outputDirectory, { recursive: true });
  for (const locale of config.locales) {
    const results = [
      ...(customResults.get(locale) ?? []),
      ...(manifest === undefined
        ? []
        : await buildAPIResults(config, manifest, locale)),
      ...(manifest === undefined
        ? []
        : await buildReadmeResults(config, manifest, locale)),
      ...(config.manualConfigured === false
        ? []
        : await buildManualResults(config, navigationValue, locale)),
    ];

    const indexedResults = results.map(result => {
      const fields = [result.name, result.summary, result.keywords];
      const searchableText = fields
        .filter(
          (value, index) =>
            value !== '' &&
            !fields.some(
              (other, otherIndex) =>
                otherIndex !== index &&
                other.includes(value) &&
                (other.length > value.length || otherIndex < index),
            ),
        )
        .join(' ');

      return {
        ...result,
        ...pinyinFields(searchableText, result.sourceLocale),
      };
    });

    await writeFile(
      path.join(outputDirectory, `${locale}.json`),
      `${JSON.stringify(indexedResults)}\n`,
    );
    counts[locale] = results.length;
  }

  return counts;
}
