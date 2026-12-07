import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import type { TestContext } from 'vitest';
import { buildStaticRoutes } from '@galacean/docs-tools';

const execFileAsync = promisify(execFile);

async function fixture(t: TestContext) {
  const repositoryRoot = await mkdtemp(
    path.join(os.tmpdir(), 'docs-static-routes-'),
  );
  const distDirectory = path.join(repositoryRoot, 'site/dist');
  const dataDirectory = path.join(repositoryRoot, 'site/public/data');
  const apiDirectory = path.join(dataDirectory, 'api');
  const manualDirectory = path.join(repositoryRoot, 'site/manual-content');
  const searchDirectory = path.join(dataDirectory, 'search');
  const template =
    '<html lang="zh-CN"><head><link rel="icon" href="/docs/favicon.svg">' +
    '<script src="/docs/assets/app.js"></script></head><body><div id="root"></div></body></html>';

  await mkdir(path.join(distDirectory, 'assets'), { recursive: true });
  await mkdir(path.join(manualDirectory, 'en'), { recursive: true });
  await mkdir(path.join(manualDirectory, 'zh-CN'), { recursive: true });
  await mkdir(searchDirectory, { recursive: true });
  await mkdir(apiDirectory, { recursive: true });
  await writeFile(path.join(distDirectory, 'index.html'), template);
  await writeFile(path.join(distDirectory, 'favicon.svg'), '<svg/>');
  await writeFile(path.join(distDirectory, 'assets/app.js'), '');
  await writeFile(
    path.join(apiDirectory, 'manifest.json'),
    JSON.stringify({
      schemaVersion: 2,
      defaultVersion: 'current',
      packages: [],
    }),
  );
  await writeFile(
    path.join(repositoryRoot, 'site/site.config.ts'),
    `export default ${JSON.stringify({
      siteName: 'Fixture Docs',
      pages: [{ slug: null }],
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: 'site/public/data/api' },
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
  for (const locale of ['en', 'zh-CN']) {
    await writeFile(
      path.join(searchDirectory, `${locale}.json`),
      JSON.stringify([{ target: {kind: 'manual', locale, slug: 'intro'} }]),
    );
    await writeFile(
      path.join(manualDirectory, locale, 'intro.md'),
      '# Intro\n\nNo local links.\n',
    );
  }
  t.onTestFinished(() => rm(repositoryRoot, { recursive: true, force: true }));

  return {
    repositoryRoot,
    distDirectory,
    manualDirectory,
    config: {
      repositoryRoot,
      configPath: path.join(repositoryRoot, 'site/site.config.ts'),
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      apiDirectory,
      manualDirectory,
      apiTranslationDirectory: path.join(
        repositoryRoot,
        'tmp/docs-tools/api-translation',
      ),
      siteName: 'Fixture Docs',
      pages: [{ slug: null }],
    },
  };
}

void test('builds localized deep links and validates a subpath artifact', async t => {
  const values = await fixture(t);
  const result = await buildStaticRoutes(values.config, {
    base: '/docs/',
    origin: 'https://example.test',
  });
  const routes = JSON.parse(
    await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8'),
  ) as string[];
  const english = await readFile(
    path.join(values.distDirectory, 'en/index.html'),
    'utf8',
  );
  const notFound = await readFile(
    path.join(values.distDirectory, '404.html'),
    'utf8',
  );

  assert.equal(result.routes, 8);
  assert.ok(result.bytes > 0);
  assert.ok(routes.includes('/en/manual/intro/'));
  assert.match(english, /canonical[^>]+https:\/\/example\.test\/docs\/en\//u);
  assert.match(
    english,
    /hreflang="zh-CN" href="https:\/\/example\.test\/docs\/zh-CN\//u,
  );
  assert.match(notFound, /Fixture Docs/u);
  assert.match(notFound, /<a href="\/docs\/">Home<\/a>/u);
  assert.equal(
    await readFile(path.join(values.distDirectory, '.nojekyll'), 'utf8'),
    '',
  );
});

void test('builds localized custom site pages with titles and static routes', async t => {
  const values = await fixture(t);
  const result = await buildStaticRoutes(
    {
      ...values.config,
      pages: [
        { slug: null },
        { slug: 'custom-page', title: { en: 'Custom page', 'zh-CN': '自定义页面' } },
      ],
    },
    { base: '/docs/', origin: 'https://example.test' },
  );
  const routes = JSON.parse(
    await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8'),
  ) as string[];
  const english = await readFile(
    path.join(values.distDirectory, 'en/custom-page/index.html'),
    'utf8',
  );
  const chinese = await readFile(
    path.join(values.distDirectory, 'zh-CN/custom-page/index.html'),
    'utf8',
  );

  assert.equal(result.routes, 10);
  assert.ok(routes.includes('/en/custom-page/'));
  assert.ok(routes.includes('/zh-CN/custom-page/'));
  assert.match(english, /<title>Custom page \| Fixture Docs<\/title>/u);
  assert.match(chinese, /<title>自定义页面 \| Fixture Docs<\/title>/u);
  assert.match(english, /canonical[^>]+https:\/\/example\.test\/docs\/en\/custom-page\//u);
});

void test('builds manual routes without API configuration or an API manifest', async t => {
  const values = await fixture(t);
  const searchDirectory = path.join(
    path.dirname(values.config.manualDirectory),
    'search',
  );
  const manifestDirectory = path.dirname(values.config.apiDirectory);

  await mkdir(searchDirectory, { recursive: true });
  for (const locale of ['en', 'zh-CN']) {
    await writeFile(
      path.join(searchDirectory, `${locale}.json`),
      JSON.stringify([{ target: {kind: 'manual', locale, slug: 'intro'} }]),
    );
  }
  await rm(path.join(manifestDirectory, 'api'), {
    recursive: true,
    force: true,
  });
  const result = await buildStaticRoutes(
    { ...values.config, apiConfigured: false },
    { base: '/docs/' },
  );
  const routes = JSON.parse(
    await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8'),
  ) as string[];

  assert.equal(result.routes, 6);
  assert.ok(routes.includes('/en/manual/intro/'));
  assert.ok(!routes.includes('/en/api/'));
});

void test('builds API routes without manual configuration or navigation', async t => {
  const values = await fixture(t);
  const manualDirectory = path.join(
    path.dirname(values.config.apiDirectory),
    'manual',
  );
  const searchDirectory = path.dirname(values.config.apiDirectory);

  await rm(values.manualDirectory, { recursive: true, force: true });
  await mkdir(path.join(searchDirectory, 'search'), { recursive: true });
  for (const locale of ['en', 'zh-CN']) {
    await writeFile(
      path.join(searchDirectory, 'search', `${locale}.json`),
      '[]\n',
    );
  }
  const result = await buildStaticRoutes(
    { ...values.config, manualDirectory, manualConfigured: false },
    { base: '/docs/' },
  );
  const routes = JSON.parse(
    await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8'),
  ) as string[];

  assert.equal(result.routes, 4);
  assert.ok(routes.includes('/en/api/'));
  assert.ok(!routes.includes('/en/manual/'));
});

void test('requires linked manual images to exist inside the locale manual directory', async t => {
  const values = await fixture(t);
  const manualDirectory = path.join(values.manualDirectory, 'en/intro');
  const manualPath = path.join(values.manualDirectory, 'en/intro.md');

  await mkdir(manualDirectory, { recursive: true });
  await writeFile(path.join(manualDirectory, 'diagram.svg'), '<svg/>');
  await writeFile(manualPath, '# Intro\n\n![Diagram](diagram.svg)\n');
  await buildStaticRoutes(values.config, { base: '/docs/' });
  assert.equal(await readFile(path.join(values.distDirectory, 'en/manual/intro/diagram.svg'), 'utf8'), '<svg/>');

  await rm(path.join(manualDirectory, 'diagram.svg'));
  await assert.rejects(
    buildStaticRoutes(values.config, { base: '/docs/' }),
    /Manual asset does not exist/u,
  );
});

void test('copies and validates assets linked only from manual overviews', async t => {
  const values = await fixture(t);
  const directory = path.join(values.manualDirectory, 'en/assets');

  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'overview.svg'), '<svg/>');
  await writeFile(path.join(values.manualDirectory, 'en/index.md'),
    '# Manual\n\n![Overview](./assets/overview.svg)\n\n[Intro](./intro.md?tab=examples#setup)\n');
  await buildStaticRoutes(values.config, { base: '/docs/' });
  assert.equal(await readFile(path.join(values.distDirectory, 'en/manual/assets/overview.svg'), 'utf8'), '<svg/>');

  await rm(path.join(directory, 'overview.svg'));
  await assert.rejects(buildStaticRoutes(values.config, { base: '/docs/' }), /Manual asset does not exist/u);
});

void test('validates HTML manual image assets under the locale manual directory', async t => {
  const values = await fixture(t);
  const manualRoot = values.manualDirectory;
  const navigationPath = path.join(manualRoot, 'navigation.json');
  const navigation = JSON.parse(await readFile(navigationPath, 'utf8')) as {
    slug: string;
    title: Record<string, string>;
    group: Record<string, string>;
  }[];

  await writeFile(
    navigationPath,
    JSON.stringify([
      {
        ...navigation[0],
        format: { en: 'html', 'zh-CN': 'markdown' },
      },
    ]),
  );
  await mkdir(path.join(manualRoot, 'en/intro'), { recursive: true });
  await writeFile(
    path.join(manualRoot, 'en/intro.html'),
    '<article><h1>Intro</h1><img src="diagram.svg" alt="Diagram"></article>',
  );
  await writeFile(path.join(manualRoot, 'en/intro/diagram.svg'), '<svg/>');

  await buildStaticRoutes(values.config, { base: '/docs/' });

  await rm(path.join(manualRoot, 'en/intro/diagram.svg'));
  await assert.rejects(
    buildStaticRoutes(values.config, { base: '/docs/' }),
    /Manual asset does not exist/u,
  );
});

void test('does not validate custom data-video-src attributes as local assets', async t => {
  const values = await fixture(t);
  const manualRoot = values.manualDirectory;
  const navigationPath = path.join(manualRoot, 'navigation.json');
  const navigation = JSON.parse(await readFile(navigationPath, 'utf8')) as {
    slug: string;
    title: Record<string, string>;
    group: Record<string, string>;
  }[];

  await writeFile(
    navigationPath,
    JSON.stringify([
      {
        ...navigation[0],
        format: { en: 'html', 'zh-CN': 'markdown' },
      },
    ]),
  );
  await writeFile(
    path.join(manualRoot, 'en/intro.html'),
    '<article data-video-src="inputs/prod/yuque/missing.mp4"></article>',
  );

  await buildStaticRoutes(values.config, { base: '/docs/' });
});

void test('rejects invalid bases and unmaterialized search routes', async t => {
  const values = await fixture(t);

  await assert.rejects(
    buildStaticRoutes(values.config, { base: '../escape' }),
    /Invalid static site base/u,
  );
  await writeFile(
    path.join(values.repositoryRoot, 'site/public/data/search/en.json'),
    JSON.stringify([{ target: {kind: 'package', locale: 'en', packageKey: 'missing'} }]),
  );
  await assert.rejects(
    buildStaticRoutes(values.config),
    /Search route has no static entry/u,
  );
});

void test('validates custom page search targets with queries and accepts external video targets', async t => {
  const values = await fixture(t);
  const config = { ...values.config, pages: [{ slug: null }, { slug: 'examples', title: { en: 'Examples', 'zh-CN': '示例' } }] };

  for (const locale of config.locales) {
    await writeFile(path.join(config.apiDirectory, '../search', `${locale}.json`), JSON.stringify([
      { target: { kind: 'page', locale, slug: 'examples', query: { sample: 'react-点击' } } },
      { target: { kind: 'external', locale, url: 'https://video.example/watch' } },
    ]));
  }
  await buildStaticRoutes(config, { base: '/docs/' });
  assert.ok((await readFile(path.join(values.distDirectory, 'en/examples/index.html'), 'utf8')).includes('Fixture Docs'));
  await writeFile(path.join(config.apiDirectory, '../search/en.json'), JSON.stringify([
    { target: { kind: 'page', locale: 'en', slug: 'missing' } },
  ]));
  await assert.rejects(buildStaticRoutes(config), /Search route has no static entry/u);
});

void test('runs routes build from the mjs CLI with configured distDirectory and deployment environment', async t => {
  const values = await fixture(t);
  const cliPath = path.resolve(import.meta.dirname, '../bin/galacean-docs.mjs');
  const configPath = path.join(values.repositoryRoot, 'site/site.config.ts');

  const dist = path.join(values.repositoryRoot, 'dist');

  await rename(values.distDirectory, dist);
  await writeFile(
    configPath,
    `export default ${JSON.stringify({
      siteName: 'Fixture Docs',
      distDirectory: 'dist',
      sourceLocale: 'en',
      locales: ['en', 'zh-CN'],
      api: { dataDirectory: 'site/public/data/api' },
      manual: { dataDirectory: 'site/manual-content' },
      pages: [
        { slug: null },
        { slug: 'custom-page', title: { en: 'Custom page', 'zh-CN': '自定义页面' } },
      ],
      translationDirectory: 'tmp/docs-tools',
    })} as const;\n`,
  );

  const result = await execFileAsync(
    process.execPath,
    [cliPath, 'routes', 'build', '--config', 'site/site.config.ts'],
    {
      cwd: values.repositoryRoot,
      env: {
        ...process.env,
        SITE_BASE_PATH: '/docs/',
        VITE_SITE_ORIGIN: 'https://example.test',
      },
    },
  );

  assert.match(result.stdout, /Static routes: 10; .*base \/docs\//u);
  const html = await readFile(
    path.join(dist, 'en/custom-page/index.html'),
    'utf8',
  );

  assert.match(html, /<title>Custom page \| Fixture Docs<\/title>/u);
  assert.match(html, /https:\/\/example\.test\/docs\/en\//u);
});

void test('generates metadata and sitemap entries without rendering route bodies', async t => {
  const values = await fixture(t);
  const config = {
    ...values.config,
    defaultLocale: 'zh-CN',
    pages: [
      { slug: null, seo: { description: { en: 'Project home', 'zh-CN': '项目首页' } } },
      { slug: 'about', title: { en: 'About', 'zh-CN': '关于' } },
      { slug: 'tool', title: { en: 'Tool', 'zh-CN': '工具' }, seo: { description: { en: 'A $& B tool' } } },
    ],
  };
  const template = await readFile(path.join(values.distDirectory, 'index.html'), 'utf8');

  await writeFile(path.join(values.distDirectory, 'index.html'), template.replace('</head>',
    '<title>Old title</title><meta name="description" content="Old description">' +
    '<link rel="alternate" type="application/rss+xml" href="https://example.test/feed.xml"></head>'));
  await buildStaticRoutes(config, { base: '/docs/', origin: 'https://example.test' });
  const read = (filename: string) => readFile(path.join(values.distDirectory, filename), 'utf8');
  const root = await read('index.html');
  const manual = await read('en/manual/intro/index.html');
  const sitemap = await read('sitemap.xml');

  for (const filename of ['index.html', 'en/index.html', 'en/manual/index.html',
    'en/manual/intro/index.html', 'en/about/index.html', 'zh-CN/about/index.html', 'en/tool/index.html']) {
    const html = await read(filename);

    assert.match(html, /<div id="root"><\/div>/u);
    assert.doesNotMatch(html, /<main|<h1|No local links/u);
    assert.equal(html.match(/<title>/gu)?.length, 1);
    assert.equal(html.match(/name="description"/gu)?.length, 1);
    assert.equal(html.match(/rel="canonical"/gu)?.length, 1);
  }
  assert.match(root, /<html lang="zh-CN" dir="ltr">/u);
  assert.equal(root, await read('zh-CN/index.html'));
  assert.match(root, /content="项目首页"/u);
  assert.match(root, /canonical[^>]+https:\/\/example.test\/docs\/zh-CN\//u);
  assert.match(root, /type="application\/rss\+xml"/u);
  assert.match(manual, /<title>Introduction \| Fixture Docs<\/title>/u);
  assert.match(manual, /content="Documentation and reference for Introduction\."/u);
  assert.match(await read('en/tool/index.html'), /content="A \$&amp; B tool"/u);
  for (const locale of config.locales) {
    for (const suffix of ['', 'about/', 'tool/', 'manual/', 'manual/intro/', 'api/']) {
      assert.ok(sitemap.includes(`<loc>https://example.test/docs/${locale}/${suffix}</loc>`));
    }
  }
  assert.doesNotMatch(sitemap, /\/404|<loc>https:\/\/example.test\/docs\/<\/loc>/u);
  assert.match(await read('404.html'), /name="robots" content="noindex"/u);
  await assert.rejects(read('robots.txt'), /ENOENT/u);

  await buildStaticRoutes(config, { base: '/docs/', origin: 'https://example.test' });
  assert.equal(await read('index.html'), root);
});

void test('preserves SVG titles and inline script text when replacing head metadata', async t => {
  const { config, distDirectory } = await fixture(t);
  const filename = path.join(distDirectory, 'index.html');
  const script = '<script>const markup = "<title>example</title>";</script>';
  const svg = '<svg><title>Brand icon</title></svg>';
  const template = (await readFile(filename, 'utf8'))
    .replace('</head>', script + '<meta name=description content="x > y"></head>')
    .replace('</body>', svg + '</body>');

  await writeFile(filename, template);
  await buildStaticRoutes(config, { base: '/docs/' });
  const html = await readFile(filename, 'utf8');

  assert.ok(html.includes(svg));
  assert.ok(html.includes(script));
  assert.doesNotMatch(html, /x > y/u);
});

void test('generates robots only at the origin root', async t => {
  const values = await fixture(t);

  await writeFile(path.join(values.distDirectory, 'index.html'),
    '<html><head></head><body><div id="root"></div></body></html>');
  await buildStaticRoutes(values.config, { base: '/', origin: 'https://example.test' });
  assert.match(await readFile(path.join(values.distDirectory, 'robots.txt'), 'utf8'),
    /Sitemap: https:\/\/example.test\/sitemap.xml/u);
  await buildStaticRoutes(values.config, { base: '/docs/', origin: 'https://example.test' });
  await assert.rejects(readFile(path.join(values.distDirectory, 'robots.txt')), /ENOENT/u);
  assert.match(await readFile(path.join(values.distDirectory, 'sitemap.xml'), 'utf8'), /\/docs\/en\//u);
  await buildStaticRoutes(values.config, { base: '/' });
  await assert.rejects(readFile(path.join(values.distDirectory, 'sitemap.xml')), /ENOENT/u);
  await assert.rejects(readFile(path.join(values.distDirectory, 'robots.txt')), /ENOENT/u);
});

void test('lists package entries without reading README data and excludes symbol aliases from sitemap', async t => {
  const values = await fixture(t);
  const entries = [{
    key: 'root', source: 'src/index.ts', types: 'dist/index.d.ts', id: 1,
    symbols: [{ name: 'parse', id: 2, kind: 64 }, { name: 'Parse', id: 3, kind: 64 }, { name: 'Widget', id: 4, kind: 256 }],
  }, {
    key: 'web', source: 'src/web.ts', types: 'dist/web.d.ts', id: 5,
    symbols: [{ name: 'Widget', id: 6, kind: 256 }],
  }];
  const version = {
    source: { repository: 'https://github.com/example/project.git' },
    version: '1.0.0', snapshot: 'a'.repeat(64), commit: 'revision', entries,
    json: { en: 'engine/1.0.0/en.api.json', 'zh-CN': 'engine/1.0.0/zh-CN.api.json' },
  };
  const pkg = {
    key: 'engine', name: '@example/engine', latestVersion: '1.0.0', entries,
    current: { ...version, version: 'current', packageVersion: '1.0.0' }, versions: [version],
  };

  await writeFile(path.join(values.repositoryRoot, 'site/public/data/api/manifest.json'), JSON.stringify({
    schemaVersion: 2, defaultVersion: 'current', packages: [pkg],
  }));
  for (const locale of values.config.locales) {
    const search = entries.map(entry => ({
      target: { kind: 'symbol', locale, packageKey: 'engine', version: 'current', symbol: 'Widget', entryKey: entry.key },
    }));

    await writeFile(path.join(values.config.apiDirectory, '../search', locale + '.json'), JSON.stringify(search));
  }
  await buildStaticRoutes(values.config, { base: '/docs/', origin: 'https://example.test' });
  const routes = JSON.parse(await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8')) as string[];

  assert.equal(routes.filter(route => route === '/en/api/engine/current/Widget/').length, 1);
  const html = await readFile(path.join(values.distDirectory, 'en/api/engine/index.html'), 'utf8');
  const sitemap = await readFile(path.join(values.distDirectory, 'sitemap.xml'), 'utf8');
  const symbol = await readFile(path.join(values.distDirectory, 'en/api/engine/current/parse--70-61-72-73-65/index.html'), 'utf8');

  assert.match(html, /<title>@example\/engine \| Fixture Docs<\/title>/u);
  assert.match(html, /<div id="root"><\/div>/u);
  assert.match(sitemap, /\/en\/api\/engine\//u);
  assert.doesNotMatch(sitemap, /current|1\.0\.0/u);
  assert.match(symbol, /<div id="root"><\/div>/u);
  assert.match(symbol, /<title>parse \| Fixture Docs<\/title>/u);
});

void test('uses custom section paths for static entries, alternates and copied assets', async t => {
  const values = await fixture(t);
  const routePaths = { home: '/help/:locale/', manual: '/help/:locale/guides/', api: '/reference/:locale/' };

  for (const locale of values.config.locales) {
    await writeFile(path.join(values.config.apiDirectory, '../search', `${locale}.json`),
      JSON.stringify([{ target: {kind: 'manual', locale, slug: 'intro'} }]));
    await mkdir(path.join(values.manualDirectory, locale, 'intro'), { recursive: true });
    await writeFile(path.join(values.manualDirectory, locale, 'intro/chart.svg'), '<svg/>');
    await writeFile(path.join(values.manualDirectory, locale, 'intro.md'), '# Intro\n\n![Chart](chart.svg)');
  }
  await buildStaticRoutes({ ...values.config, routePaths }, { base: '/docs/', origin: 'https://example.test' });
  const html = await readFile(path.join(values.distDirectory, 'help/en/guides/intro/index.html'), 'utf8');

  assert.match(html, /https:\/\/example\.test\/docs\/help\/en\/guides\/intro\//u);
  assert.match(html, /https:\/\/example\.test\/docs\/help\/zh-CN\/guides\/intro\//u);
  assert.equal(await readFile(path.join(values.distDirectory, 'help/en/guides/intro/chart.svg'), 'utf8'), '<svg/>');
});

void test('builds a standalone manual without requiring a separate homepage', async t => {
  const values = await fixture(t);

  const searchDirectory = path.join(path.dirname(values.manualDirectory), 'search');

  await mkdir(searchDirectory, { recursive: true });
  for (const locale of values.config.locales) {
    await writeFile(path.join(searchDirectory, `${locale}.json`),
      JSON.stringify([{ target: {kind: 'manual', locale, slug: 'intro'} }]));
  }
  const result = await buildStaticRoutes({ ...values.config, pages: [], apiConfigured: false,
    routePaths: { manual: '/:locale/' },
  }, { base: '/docs/' });

  assert.equal(result.routes, 4);
  const routes = JSON.parse(await readFile(path.join(values.distDirectory, 'routes.json'), 'utf8')) as string[];

  assert.ok(routes.includes('/en/intro/'));
  assert.ok(!routes.includes('/en/manual/'));
});
