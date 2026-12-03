import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import { loadDocsProjectConfig } from '@galacean/docs-tools';

void test('resolves custom search sources inside the repository and validates localized categories', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-search-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const writeConfig = (search: unknown) => writeFile(path.join(root, 'docs.config.json'), JSON.stringify({
    sourceLocale: 'en', locales: ['en', 'zh-CN'], search,
  }));
  const category = { key: 'examples', title: { en: 'Examples', 'zh-cn': '示例' } };

  await writeConfig({ categories: [category], sources: ['content/search.json'] });
  const config = await loadDocsProjectConfig('docs.config.json', root);

  assert.deepEqual(config.search?.sources, [path.join(config.repositoryRoot, 'content/search.json')]);
  assert.deepEqual(config.search?.categories?.[0]?.title, { en: 'Examples', 'zh-CN': '示例' });
  for (const search of [{ categories: [{ ...category, key: 'manual' }] }, { categories: [{ ...category, title: { en: 'Examples' } }] }, { sources: [null] }, { sources: ['../escape.json'] }]) {
    await writeConfig(search);
    await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /search|Search/u);
  }
});

void test('preserves optional data environment prefixes', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-data-environments-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const dataBaseURLs of [{}, { development: '/docs-preview' }, { production: '/assets/docs' }]) {
    await writeFile(path.join(root, 'docs.config.json'), JSON.stringify({
      sourceLocale: 'en', locales: ['en'], dataBaseUrls: dataBaseURLs,
    }));
    const config = await loadDocsProjectConfig('docs.config.json', root);

    assert.deepEqual(config.dataBaseURLs, dataBaseURLs);
  }

});

void test('normalizes collection section locale keys and rejects incomplete labels', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-collection-sections-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const filename = path.join(root, 'docs.config.json');
  const writeConfig = (section: unknown) => writeFile(filename, JSON.stringify({
    sourceLocale: 'en', locales: ['en', 'zh-CN'],
    manual: { dataDirectory: 'data/manual', collections: [{ key: 'guides', section,
      source: { type: 'local', directory: 'content', locale: 'en' },
    }] },
  }));

  await writeConfig({ en: 'User documentation', 'zh-cn': '用户文档' });
  const config = await loadDocsProjectConfig('docs.config.json', root);

  assert.deepEqual(config.manuals?.[0]?.section, { en: 'User documentation', 'zh-CN': '用户文档' });
  for (const section of ['Guides', {}, { en: 'Guides' }, { en: 'Guides', 'zh-CN': ' ' }, { en: 'Guides', 'zh-CN': '指南', ja: 'ガイド' }]) {
    await writeConfig(section);
    await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /section must declare a non-empty string/u);
  }
  await writeConfig({ en: 'Guides', 'zh-cn': '指南', 'zh-CN': '指南' });
  await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /Duplicate normalized locale map key/u);
});

void test('rejects empty locales and conflicting page routes', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-project-validation-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  for (const input of [
    { sourceLocale: 'en', locales: [] },
    { sourceLocale: 'en', locales: ['en'], pages: [{ slug: 'manual', title: { en: 'Manual' } }] },
  ]) {
    await writeFile(path.join(root, 'docs.config.json'), JSON.stringify(input));
    await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /Invalid docs site config/u);
  }
});

void test('rejects whitespace-only page titles in each configured locale', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-project-page-title-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'docs.config.json'), JSON.stringify({
    sourceLocale: 'en',
    locales: ['en', 'zh-CN'],
    pages: [{ slug: 'about', title: { en: 'About', 'zh-CN': '   ' } }],
  }));

  await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /title\.zh-CN must be a non-empty string/u);
});

void test('rejects invalid menu icon and external link values', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-project-menu-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'docs.config.json'), JSON.stringify({
    sourceLocale: 'en',
    locales: ['en'],
    pages: [{ slug: 'about', title: { en: 'About' }, trailingIcon: 1, external: ' ' }],
  }));
  await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /trailingIcon.*external/u);
});

void test('loads TypeScript site config and resolves configured paths from repository root', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'site'));
  await writeFile(
    path.join(root, 'site/site.config.ts'),
    `export default {
    sourceLocale: 'zh-CN',
    locales: ['zh-CN', 'en'],
    api: { dataDirectory: 'site/public/data/api' },
    manual: { dataDirectory: 'site/generated/manual' },
    pages: [
      { slug: null },
      {
        slug: 'custom-page',
        title: { en: 'Custom page', 'zh-CN': '自定义页面' },
        icon: 'source',
        trailingIcon: 'external',
        external: 'https://example.com/tutorials',
      },
    ],
    translationDirectory: 'tmp/docs-tools',
  } satisfies Record<string, unknown>;\n`,
  );

  const config = await loadDocsProjectConfig('site/site.config.ts', root);

  assert.equal(config.sourceLocale, 'zh-CN');
  assert.deepEqual(config.locales, ['zh-CN', 'en']);
  assert.deepEqual(config.pages, [
    { slug: null },
    {
      slug: 'custom-page',
      title: { 'zh-CN': '自定义页面', en: 'Custom page' },
      icon: 'source',
      trailingIcon: 'external',
      external: 'https://example.com/tutorials',
    },
  ]);
  assert.equal(
    config.apiDirectory,
    path.join(config.repositoryRoot, 'site/public/data/api'),
  );
  assert.equal(
    config.manualDirectory,
    path.join(config.repositoryRoot, 'site/generated/manual'),
  );
  assert.equal(
    config.translationDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools'),
  );
  assert.equal(
    config.apiTranslationDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools/api-translation'),
  );
  assert.equal(
    config.translationCacheDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools/translation-cache'),
  );
});

void test('loads site config without API configuration', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      manual: { dataDirectory: 'site/public/data/manual' },
    }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.equal(config.apiConfigured, false);
  assert.equal(
    config.apiDirectory,
    path.join(config.repositoryRoot, 'site/public/data/api'),
  );
  assert.equal(
    config.manualDirectory,
    path.join(config.repositoryRoot, 'site/public/data/manual'),
  );
});

void test('loads API-only config without a manual directory', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      api: { dataDirectory: 'site/public/data/api' },
    }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.equal(config.apiConfigured, true);
  assert.equal(config.manualConfigured, false);
  assert.equal(
    config.manualDirectory,
    path.join(config.repositoryRoot, 'site/public/data/manual'),
  );
});

void test('loads inline api.versions configuration', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      api: {
        dataDirectory: 'site/data/api',
        repository: 'https://github.com/example/project.git',
        versions: ['1.2.3', '1.2.4'],
      },
    }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.deepEqual(config.apiVersions, {
    repository: 'https://github.com/example/project.git',
    versions: ['1.2.3', '1.2.4'],
  });
});

void test('loads the shared translation and data URL config and rejects legacy fields', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: {
        dataDirectory: 'site/data/api',
        generation: { scope: 'latest' },
      },
      manual: { dataDirectory: 'site/data/manual' },
      translationDirectory: 'tmp/docs-tools',
      dataBaseUrls: { production: 'https://cdn.example.com/docs', development: 'https://dev.example.com/docs' },
    }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.equal(
    config.translationDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools'),
  );
  assert.equal(
    config.apiTranslationDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools/api-translation'),
  );
  assert.equal(
    config.translationCacheDirectory,
    path.join(config.repositoryRoot, 'tmp/docs-tools/translation-cache'),
  );
  assert.deepEqual(config.dataBaseURLs, { production: 'https://cdn.example.com/docs', development: 'https://dev.example.com/docs' });

  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      translationWorkDirectory: 'tmp/old',
      dataBaseUrls: { production: 123 },
    }),
  );

  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /translationWorkDirectory is no longer supported.*dataBaseUrls/u,
  );
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      api: { dataDirectory: 'site/data/api', generation: { scope: 'all' } },
    }),
  );
  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /api\.generation\.scope must be latest/u,
  );
});

void test('loads config without API or manual directories', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({ sourceLocale: 'en', locales: ['en'] }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.equal(config.apiConfigured, false);
  assert.equal(config.manualConfigured, false);
  assert.equal(
    config.apiDirectory,
    path.join(config.repositoryRoot, 'site/public/data/api'),
  );
  assert.equal(
    config.manualDirectory,
    path.join(config.repositoryRoot, 'site/public/data/manual'),
  );
});

void test('rejects config and data paths that escape the repository root', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: '../outside' },
      manual: { dataDirectory: 'site/public/data/manual' },
    }),
  );
  await assert.rejects(
    loadDocsProjectConfig('../outside.json', root),
    /inside the repository/u,
  );
  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /stay inside the repository/u,
  );
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: 'site/public/data/api' },
      manual: { dataDirectory: '../outside' },
    }),
  );
  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /stay inside the repository/u,
  );
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: 'site/public/data/api' },
      manual: { dataDirectory: 42 },
    }),
  );
  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /manual\.dataDirectory must be a string/u,
  );
});

void test('rejects symlinked API directories', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));
  const outside = await mkdtemp(path.join(os.tmpdir(), 'docs-site-outside-'));

  t.onTestFinished(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });
  await symlink(outside, path.join(root, 'api-link'));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: 'api-link' },
      manual: { dataDirectory: 'site/public/data/manual' },
    }),
  );

  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /Symlink paths are not allowed/u,
  );
});

void test('loads Yuque and local manual collections with repository-relative paths', async t => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'docs-site-manual-config-'),
  );

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      api: {
        dataDirectory: 'site/public/data/api',
        packages: [
          {
            key: 'product-guide',
            name: '@example/product-guide',
            directory: 'packages/product-guide',
            tsconfig: 'tsconfig.json',
            entries: [
              {
                key: 'root',
                source: 'src/index.ts',
                types: 'dist/index.d.ts',
              },
            ],
            readme: {
              sourceLocale: 'en',
              files: {
                'zh-CN': 'README-zh_CN.md',
                en: 'README.md',
              },
            },
          },
        ],
      },
      manual: {
        dataDirectory: 'site/public/data/manual',
        collections: [
          {
            key: 'product-guide',
            routePrefix: 'product',
            source: {
              type: 'yuque',
              mode: 'repo',
              baseURL: 'https://yuque.internal/api/v2',
              namespace: 'team/product-guide',
              tokenEnv: 'token',
              locale: 'zh-CN',
            },
            ignore: {
              docIds: ['123'],
              slugs: ['draft'],
              titleContains: ['[private]'],
            },
          },
          {
            key: 'selected',
            source: {
              type: 'yuque',
              mode: 'documents',
              baseURL: 'https://www.yuque.com/api/v2',
              tokenEnv: 'YUQUE_TOKEN',
              locale: 'zh-CN',
              documents: [
                {
                  namespace: 'team/one',
                  slug: 'article',
                  routeSlug: 'article',
                  group: '精选',
                },
              ],
            },
          },
          {
            key: 'local',
            source: {
              type: 'local',
              directory: 'site/manual-local/developer',
              locale: 'en',
            },
          },
        ],
      },
    }),
  );

  const config = await loadDocsProjectConfig('site.config.json', root);

  assert.equal(
    config.apiPackages?.[0]?.readme?.files['en'],
    path.join(config.repositoryRoot, 'packages/product-guide/README.md'),
  );
  assert.equal(config.apiPackages?.[0]?.readme?.sourceLocale, 'en');
  assert.equal(config.manuals?.length, 3);
  assert.equal(config.manuals?.[0]?.source.type, 'yuque');
  assert.deepEqual(
    config.manuals?.[1]?.source.type === 'yuque' &&
      config.manuals[1].source.mode === 'documents'
      ? config.manuals[1].source.documents.map(document => document.routeSlug)
      : [],
    ['article'],
  );
  assert.equal(
    config.manuals?.[2]?.source.type === 'local'
      ? config.manuals[2].source.directory
      : undefined,
    path.join(config.repositoryRoot, 'site/manual-local/developer'),
  );
});

void test('rejects legacy top-level API and manual fields', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-site-config-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      api: { dataDirectory: 'site/public/data/api' },
      packageReadmes: { engine: { en: 'packages/engine/README.md' } },
      packageReadmeSourceLocales: { engine: 'en' },
      manual: { dataDirectory: 'site/public/data/manual' },
      manuals: [],
    }),
  );

  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /packageReadmes must be configured under api/u,
  );

  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'en',
      locales: ['en'],
      api: {
        dataDirectory: 'site/public/data/api',
        packageReadmes: { engine: { en: 'packages/engine/README.md' } },
      },
    }),
  );

  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /api\.packageReadmes must be configured under api\.packages/u,
  );
});

void test('rejects invalid Yuque credentials, selectors, route slugs, and duplicate collection keys', async t => {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'docs-site-manual-config-'),
  );

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'site.config.json'),
    JSON.stringify({
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      api: { dataDirectory: 'site/public/data/api' },
      manual: {
        dataDirectory: 'site/public/data/manual',
        collections: [
          {
            key: 'invalid',
            source: {
              type: 'yuque',
              mode: 'documents',
              baseURL: 'file:///etc/passwd',
              tokenEnv: 'token-value',
              locale: 'zh-CN',
              documents: [
                {
                  namespace: 'team/book',
                  slug: 'article',
                  routeSlug: '../escape',
                },
              ],
            },
            ignore: { documentRefs: [{ namespace: 'team', slug: 'article' }] },
          },
          {
            key: 'invalid',
            source: {
              type: 'local',
              directory: '../outside',
              locale: 'fr',
            },
          },
        ],
      },
    }),
  );

  await assert.rejects(
    loadDocsProjectConfig('site.config.json', root),
    /Invalid docs site config.*manual\.collections/u,
  );
});

void test('accepts page descriptions and rejects invalid locale maps or unsupported SEO fields', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-page-seo-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const seo = { description: { en: 'About this project' } };
  const input = {
    sourceLocale: 'en', locales: ['en', 'zh-CN'], defaultLocale: 'zh-CN',
    pages: [{ slug: null, seo }, { slug: 'about', title: { en: 'About', 'zh-CN': '关于' }, seo }],
  };
  const filename = path.join(root, 'docs.config.json');

  await writeFile(filename, JSON.stringify(input));
  const config = await loadDocsProjectConfig('docs.config.json', root);

  assert.equal(config.defaultLocale, 'zh-CN');
  assert.deepEqual(config.pages?.[0]?.seo, seo);
  for (const invalid of [
    { description: { fr: 'Unsupported language' } },
    { description: { en: '' } },
    { description: { en: 12 } },
    { description: 'About this project' },
    { unsupported: { en: 'Unknown field' } },
  ]) {
    await writeFile(filename, JSON.stringify({ ...input, pages: [{ slug: null, seo: invalid }] }));
    await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /pages\[0\]\.seo/u);
  }
  await writeFile(filename, JSON.stringify({ ...input, defaultLocale: 'fr' }));
  await assert.rejects(loadDocsProjectConfig('docs.config.json', root), /defaultLocale/u);
});
