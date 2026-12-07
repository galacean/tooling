import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import type { TestContext } from 'vitest';
import { buildSearchIndexes } from '@galacean/docs-tools';
import type { SearchRecord } from '@galacean/docs-site';

const execFileAsync = promisify(execFile);
const locales = ['en', 'zh-CN'];
const packages = [
  {
    key: 'alpha',
    name: '@example/alpha',
    version: '1.0.0',
    id: 11,
    symbol: 'Alpha',
  },
  {
    key: 'beta',
    name: '@example/beta',
    version: '2.0.0',
    id: 22,
    symbol: 'Beta',
  },
];

void test('merges declared custom sources by destination locale and builds pinyin with truthful source locales', async t => {
  const values = await fixture(t);
  const source = path.join(values.repositoryRoot, 'custom-search.json');
  const records: SearchRecord[] = ['en', 'zh-CN'].flatMap(locale => [
    { category: 'examples', name: '点击示例', summary: '交互', keywords: 'Player', sourceLocale: 'zh-CN', target: { kind: 'page', locale, slug: 'custom-page', query: { sample: 'react-点击' } } },
    { category: 'videos', name: '视频教程', summary: '', keywords: '', sourceLocale: 'zh-CN', target: { kind: 'external', locale, url: 'https://video.example/watch' } },
  ]);
  const config = { ...values.config, search: {
    sources: [source], categories: [{ key: 'examples', title: { en: 'Examples', 'zh-CN': '示例' } }, { key: 'videos', title: { en: 'Videos', 'zh-CN': '视频' } }],
  } };

  await writeFile(source, JSON.stringify(records));
  await buildSearchIndexes(config);
  for (const locale of ['en', 'zh-CN']) {
    const output = JSON.parse(await readFile(path.join(values.outputDirectory, `${locale}.json`), 'utf8')) as SearchRecord[];
    const custom = output.filter(record => ['examples', 'videos'].includes(record.category));

    assert.equal(custom.length, 2);
    assert.ok(custom.every(record => record.target.locale === locale && record.sourceLocale === 'zh-CN'));
    assert.match(custom[0]?.pinyin ?? '', /dianji/u);
    assert.deepEqual(custom[0]?.target, records.find(record => record.target.locale === locale)?.target);
  }
  await writeFile(source, JSON.stringify([{ ...records[0], category: 'missing' }]));
  await assert.rejects(buildSearchIndexes(config), /Undeclared search category/u);
  await writeFile(source, JSON.stringify([{ ...records[0], target: { kind: 'page', locale: 'en', slug: 'missing' } }]));
  await assert.rejects(buildSearchIndexes(config), /no declared site page/u);
  await writeFile(source, JSON.stringify([{ ...records[0], target: { kind: 'external', locale: 'en', url: 'javascript:alert(1)' } }]));
  await assert.rejects(buildSearchIndexes(config), /Invalid search index/u);
});

async function fixture(t: TestContext) {
  const repositoryRoot = await mkdtemp(
    path.join(os.tmpdir(), 'docs-search-build-'),
  );
  const dataDirectory = path.join(repositoryRoot, 'site/public/data');
  const apiDirectory = path.join(dataDirectory, 'api');
  const manualDirectory = path.join(repositoryRoot, 'site/manual-content');
  const entries = packages.map((pkg, index) => ({
    key: 'root',
    source: 'src/index.ts',
    types: './dist/index.d.ts',
    id: index + 1,
    symbols: [{ name: pkg.symbol, id: pkg.id, kind: 256 }],
  }));
  const metadataPackages = packages.map((pkg, index) => ({
    key: pkg.key,
    name: pkg.name,
    version: pkg.version,
    entries: [entries[index]],
  }));
  const project = {
    id: 1,
    name: 'Search fixture',
    kind: 1,
    variant: 'project',
    schemaVersion: '2.0',
    flags: {},
    symbolIdMap: {},
    files: { entries: {}, reflections: {} },
    children: packages.map(pkg => ({
      id: pkg.id,
      name: pkg.symbol,
      kind: 256,
      variant: 'declaration',
      flags: {},
      type: { type: 'intrinsic', name: 'string' },
      comment: {
        summary: [{ kind: 'text', text: `${pkg.symbol} API summary.` }],
      },
    })),
  };
  const manifest = {
    schemaVersion: 2,
    defaultVersion: 'current',
    packages: packages.map((pkg, index) => {
      const entry = entries[index];

      if (entry === undefined) {
        throw new Error(`Missing entry fixture for package ${pkg.key}`);
      }
      const json = Object.fromEntries(
        locales.map(locale => [
          locale,
          `api/${pkg.key}/${pkg.version}/${locale}.api.json`,
        ]),
      );
      const apiEntry = { ...entry, symbols: [...entry.symbols] };
      const versionInfo = {
        source: { repository: 'https://github.com/example/project.git' },
        version: pkg.version,
        snapshot: 'a'.repeat(64),
        commit: 'fixture',
        entries: [apiEntry],
        json,
      };

      return {
        key: pkg.key,
        name: pkg.name,
        latestVersion: pkg.version,
        entries: [apiEntry],
        current: {
          ...versionInfo,
          version: 'current',
          packageVersion: pkg.version,
        },
        versions: [versionInfo],
      };
    }),
  };

  await mkdir(apiDirectory, { recursive: true });
  await writeFile(
    path.join(apiDirectory, 'manifest.json'),
    `${JSON.stringify(manifest)}\n`,
  );
  for (const [index, pkg] of packages.entries()) {
    const versionDirectory = path.join(apiDirectory, pkg.key, pkg.version);
    const packageDirectory = path.join(repositoryRoot, 'packages', pkg.key);

    await mkdir(versionDirectory, { recursive: true });
    await mkdir(packageDirectory, { recursive: true });
    await writeFile(
      path.join(packageDirectory, 'README.md'),
      `# ${pkg.name}\n\nEnglish package documentation.\n`,
    );
    if (pkg.key === 'alpha') {
      await writeFile(
        path.join(packageDirectory, 'README-zh_CN.md'),
        '# Alpha 中文包\n\n中文说明。\n',
      );
    }
    for (const locale of locales) {
      const snapshot = {
        ...project,
        locale,
        apiSnapshot: { commit: 'fixture', packages: metadataPackages },
      };

      await writeFile(
        path.join(versionDirectory, `${locale}.api.json`),
        `${JSON.stringify(snapshot)}\n`,
      );
    }
    assert.ok(entries[index]);
  }
  await mkdir(path.join(manualDirectory, 'en'), { recursive: true });
  await mkdir(path.join(manualDirectory, 'zh-CN'), { recursive: true });
  await writeFile(
    path.join(repositoryRoot, 'site/site.config.ts'),
    `export default ${JSON.stringify({
      sourceLocale: 'en',
      locales,
      pages: [
        { slug: 'custom-page', title: { en: 'Custom page', 'zh-CN': '自定义页面' } },
      ],
      api: {
        dataDirectory: 'site/public/data/api',
        packages: [
          {
            key: 'alpha',
            name: '@example/alpha',
            directory: 'packages/alpha',
            tsconfig: 'tsconfig.json',
            entries: [
              {
                key: 'root',
                source: 'src/index.ts',
                types: 'dist/index.d.ts',
              },
            ],
            readme: {
              files: {
                en: 'README.md',
                'zh-CN': 'README-zh_CN.md',
              },
            },
          },
          {
            key: 'beta',
            name: '@example/beta',
            directory: 'packages/beta',
            tsconfig: 'tsconfig.json',
            entries: [
              {
                key: 'root',
                source: 'src/index.ts',
                types: 'dist/index.d.ts',
              },
            ],
            readme: { files: { en: 'README.md' } },
          },
        ],
      },
      manual: { dataDirectory: 'site/manual-content' },
      translationDirectory: 'tmp/docs-tools',
    })} as const;\n`,
  );
  await writeFile(
    path.join(manualDirectory, 'navigation.json'),
    JSON.stringify([
      {
        slug: 'intro',
        title: { en: 'Introduction', 'zh-CN': '介绍' },
        group: { en: 'Start', 'zh-CN': '开始' },
      },
    ]),
  );
  const manualBody = `This manual explains the search fixture in detail. ${'Repeatable manual content. '.repeat(8)}`;

  for (const locale of locales) {
    await writeFile(
      path.join(manualDirectory, locale, 'intro.md'),
      `# ${locale === 'en' ? 'Introduction' : '介绍'}\n\n${manualBody}\n`,
    );
  }
  t.onTestFinished(() => rm(repositoryRoot, { recursive: true, force: true }));

  return {
    repositoryRoot,
    apiDirectory,
    manualDirectory,
    outputDirectory: path.join(dataDirectory, 'search'),
    config: {
      repositoryRoot,
      configPath: path.join(repositoryRoot, 'site/site.config.ts'),
      sourceLocale: 'en',
      locales,
      pages: [
        { slug: 'custom-page', title: { en: 'Custom page', 'zh-CN': '自定义页面' } },
      ],
      apiDirectory,
      manualDirectory,
      apiTranslationDirectory: path.join(
        repositoryRoot,
        'tmp/docs-tools/api-translation',
      ),
      apiPackages: [
        {
          key: 'alpha',
          name: '@example/alpha',
          directory: path.join(repositoryRoot, 'packages/alpha'),
          tsconfig: path.join(repositoryRoot, 'packages/alpha/tsconfig.json'),
          entries: [],
          readme: {
            files: {
              en: path.join(repositoryRoot, 'packages/alpha/README.md'),
              'zh-CN': path.join(
                repositoryRoot,
                'packages/alpha/README-zh_CN.md',
              ),
            },
          },
        },
        {
          key: 'beta',
          name: '@example/beta',
          directory: path.join(repositoryRoot, 'packages/beta'),
          tsconfig: path.join(repositoryRoot, 'packages/beta/tsconfig.json'),
          entries: [],
          readme: {
            files: {
              en: path.join(repositoryRoot, 'packages/beta/README.md'),
            },
          },
        },
      ],
    },
  };
}

void test('builds search indexes from each package current path and localized content', async t => {
  const values = await fixture(t);
  const counts = await buildSearchIndexes(values.config);
  const english = JSON.parse(
    await readFile(path.join(values.outputDirectory, 'en.json'), 'utf8'),
  ) as {
    category: string;
    name: string;
    summary: string;
    pinyin: string;
    pinyinInitials: string;
    sourceLocale: string;
    target: {slug?: string; packageKey?: string};
  }[];
  const chinese = JSON.parse(
    await readFile(path.join(values.outputDirectory, 'zh-CN.json'), 'utf8'),
  ) as {
    category: string;
    name: string;
    summary: string;
    pinyin: string;
    pinyinInitials: string;
    sourceLocale: string;
    target: {slug?: string; packageKey?: string};
  }[];

  assert.ok(
    english.some(
      item =>
        item.name === 'Alpha' && item.target.packageKey === 'alpha',
    ),
  );
  assert.ok(
    english.some(
      item =>
        item.name === 'Beta' && item.target.packageKey === 'beta',
    ),
  );
  assert.ok(
    chinese.some(
      item =>
        item.name === '@example/alpha' &&
        item.sourceLocale === 'zh-CN' &&
        item.summary.includes('Alpha 中文包') &&
        item.pinyin.includes('zhongwenbao') &&
        item.pinyinInitials.includes('zwb'),
    ),
  );
  assert.ok(
    chinese.some(
      item => item.name === '@example/beta' && item.sourceLocale === 'en',
    ),
  );
  assert.ok(
    chinese.some(item => item.name === '介绍' && item.category === 'manual'),
  );
  assert.ok(!english.some(item => item.target.slug === 'custom-page'));
  assert.ok(!chinese.some(item => item.target.slug === 'custom-page'));
  assert.deepEqual(counts, { en: english.length, 'zh-CN': chinese.length });
});

void test('builds manual-only indexes without an API manifest and accepts short pages', async t => {
  const values = await fixture(t);
  const manualOnlyConfig = { ...values.config, apiConfigured: false };
  const outputDirectory = path.join(
    path.dirname(values.manualDirectory),
    'search',
  );

  Reflect.deleteProperty(manualOnlyConfig, 'apiPackages');
  await rm(path.join(values.apiDirectory, 'manifest.json'));
  await writeFile(
    path.join(values.manualDirectory, 'en/intro.md'),
    '# Introduction\n\nA short manual page.\n',
  );
  await writeFile(
    path.join(values.manualDirectory, 'zh-CN/intro.md'),
    '# 介绍\n\n简短手册内容。\n',
  );

  const counts = await buildSearchIndexes(manualOnlyConfig);
  const english = JSON.parse(
    await readFile(path.join(outputDirectory, 'en.json'), 'utf8'),
  ) as { category: string; name: string; url: string }[];
  const chinese = JSON.parse(
    await readFile(path.join(outputDirectory, 'zh-CN.json'), 'utf8'),
  ) as { category: string; name: string; url: string }[];

  assert.deepEqual(counts, { en: 1, 'zh-CN': 1 });
  assert.deepEqual(english, [
    {
      category: 'manual',
      name: 'Introduction',
      summary: 'Introduction A short manual page.',
      keywords: 'Introduction A short manual page.',
      sourceLocale: 'en',
      target: {kind: 'manual', locale: 'en', slug: 'intro'},
    },
  ]);
  assert.equal(chinese[0]?.category, 'manual');
  assert.equal(chinese[0]?.name, '介绍');
});

void test('indexes text from HTML manuals without changing their display format', async t => {
  const values = await fixture(t);
  const manualOnlyConfig = { ...values.config };

  Reflect.deleteProperty(manualOnlyConfig, 'apiPackages');
  await rm(path.join(values.apiDirectory, 'manifest.json'));
  await writeFile(
    path.join(values.manualDirectory, 'navigation.json'),
    JSON.stringify([
      {
        slug: 'intro',
        title: { en: 'Introduction', 'zh-CN': '介绍' },
        group: { en: 'Start', 'zh-CN': '开始' },
        format: { en: 'html', 'zh-CN': 'markdown' },
      },
    ]),
  );
  await writeFile(
    path.join(values.manualDirectory, 'en/intro.html'),
    '<article><h1>Introduction</h1><p>HTML body is searchable.</p></article>',
  );

  await buildSearchIndexes(manualOnlyConfig);

  const english = JSON.parse(
    await readFile(path.join(values.outputDirectory, 'en.json'), 'utf8'),
  ) as { category: string; name: string; summary: string; keywords: string }[];

  assert.equal(english.length, 1);
  assert.equal(english[0]?.name, 'Introduction');
  assert.match(english[0]?.summary ?? '', /HTML body is searchable/u);
  assert.doesNotMatch(english[0]?.summary ?? '', /<\/?(?:article|p|h1)/iu);
  assert.doesNotMatch(english[0]?.keywords ?? '', /<\/?(?:article|p|h1)/iu);
});

void test('runs search build from the mjs CLI', async t => {
  const values = await fixture(t);
  const cliPath = path.resolve(import.meta.dirname, '../bin/galacean-docs.mjs');
  const result = await execFileAsync(
    process.execPath,
    [cliPath, 'search', 'build', '--config', 'site/site.config.ts'],
    { cwd: values.repositoryRoot },
  );

  assert.match(result.stdout, /en: \d+ search results/u);
  assert.match(result.stdout, /zh-CN: \d+ search results/u);
  await readFile(path.join(values.outputDirectory, 'en.json'));
  await readFile(path.join(values.outputDirectory, 'zh-CN.json'));
});

void test('changing a host route does not change its published search index', async t => {
  const values = await fixture(t);
  const index = path.join(values.outputDirectory, 'en.json');

  await buildSearchIndexes(values.config);
  const original = await readFile(index, 'utf8');

  await buildSearchIndexes({ ...values.config, routePaths: { manual: '/help/:locale/guides/' } });
  assert.equal(await readFile(index, 'utf8'), original);
});
