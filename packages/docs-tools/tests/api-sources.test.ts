import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import type { TestContext } from 'vitest';
import { applyTranslationPairs, extractTranslationTasks, generateVersionedAPIDocumentation,
  getAPIStatus, inspectAPIVersionState, loadDocsProjectConfig, synchronizeAPILocales } from '@galacean/docs-tools';
import type { APIPackageConfig, APIVersionBuilder } from '@galacean/docs-tools';
import { apiSourceConfigs } from '../src/api/source-config';
import { validateAPIConfig } from '../src/config/api-config-validation';

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'docs-api-sources-'));

  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const pkg = (key: string): APIPackageConfig => ({ key, name: `@example/${key}`, directory: `packages/${key}`,
    tsconfig: 'tsconfig.json', entries: [{ key: 'root', source: 'src/index.ts', types: 'dist/index.d.ts' }] });
  const input = { sourceLocale: 'en', locales: ['en', 'zh-CN'], api: {
    dataDirectory: 'data/api', repository: 'https://github.com/example/runtime.git', versions: ['1.2.3'],
    packages: [pkg('engine'), { ...pkg('components'), directory: '.', source: {
      repository: 'https://github.com/example/components.git', versions: ['1.2.3'], sourceLocale: 'zh-CN',
    } }],
  } };
  const filename = path.join(root, 'docs.config.json');

  await writeFile(filename, JSON.stringify(input));
  const config = await loadDocsProjectConfig('docs.config.json', root);
  const calls: string[] = [];
  const build: APIVersionBuilder = async (source, version, repository) => {
    calls.push(repository);
    const key = source.apiPackages![0]!.key;

    return { metadata: {
      commit: (key === 'engine' ? 'a' : 'b').repeat(40), generatorVersion: '0.28.20', sourceHash: 'c'.repeat(64),
      packages: source.apiPackages!.map(pkg => ({ key: pkg.key, name: pkg.name, version,
        entries: [{ key: 'root', source: 'src/index.ts', types: 'dist/index.d.ts', id: 1,
          symbols: [{ name: 'Widget', id: 2, kind: 256 }] }] })),
    }, project: {
      schemaVersion: '2.0', id: 1, name: key, kind: 1, variant: 'project', flags: {},
      symbolIdMap: {}, files: { entries: {}, reflections: {} }, children: [{
        id: 2, name: 'Widget', kind: 256, variant: 'declaration', flags: {},
        comment: { summary: [{ kind: 'text', text: source.sourceLocale === 'en' ? 'A widget.' : '一个组件。' }], sourceLocale: source.sourceLocale },
      }],
    } };
  };
  const keys = input.api.packages.map(pkg => pkg.key);
  const generate = () => generateVersionedAPIDocumentation(config, keys, build);
  const manifest = () => readFile(path.join(config.apiDirectory, 'manifest.json'), 'utf8');

  return { root, config, input, filename, calls, build, keys, generate, manifest };
}

void test('merges independent repositories with the same tag and distinct commits and source languages', async t => {
  const values = await fixture(t);

  await assert.rejects(generateVersionedAPIDocumentation(values.config, ['components', 'unknown'], values.build), /unknown or duplicate/u);
  await assert.rejects(generateVersionedAPIDocumentation(values.config, ['components', 'components'], values.build), /unknown or duplicate/u);
  assert.equal(values.calls.length, 0);
  const result = await values.generate();

  assert.equal(result.packages, 2);
  assert.equal(result.exports, 2);
  assert.equal(values.calls.length, 2);
  assert.equal((await inspectAPIVersionState(values.config, '1.2.3')).status, 'complete');
  const statuses = await getAPIStatus(values.config);

  assert.deepEqual(statuses.map(item => item.translations.map(item => [item.packageKey, item.locale])), [
    [['engine', 'zh-CN']], [['components', 'en']],
  ]);
  await values.generate();
  assert.equal(values.calls.length, 2, 'complete sources reuse their own snapshots');
  const manifest = JSON.parse(await values.manifest());

  assert.deepEqual(manifest.packages.map((pkg: { current: { source: { repository: string } } }) => pkg.current.source.repository), values.calls);
  values.config.locales.push('ja');
  assert.equal((await synchronizeAPILocales(values.config)).versions, 2);
  assert.equal((await inspectAPIVersionState(values.config, '1.2.3')).status, 'complete');
});

void test('keeps each source latest version and selects only repositories containing an explicit version', async t => {
  const values = await fixture(t);

  values.config.apiPackages![1]!.source!.versions = ['2.0.0'];
  await values.generate();
  const manifest = JSON.parse(await values.manifest());

  assert.deepEqual(manifest.packages.map((pkg: { latestVersion: string }) => pkg.latestVersion), ['1.2.3', '2.0.0']);
  const result = await generateVersionedAPIDocumentation(values.config, values.keys, values.build, undefined, { version: '2.0.0' });

  assert.equal(result.packages, 1);
  assert.equal(values.calls.length, 2);
});

void test('records unavailable tag packages without losing their newer versions or rebuilding history', async t => {
  const values = await fixture(t);
  const engine = values.config.apiPackages![0]!;

  values.config.apiVersions!.versions = ['1.2.3', '2.0.0'];
  values.config.apiPackages!.push({ ...engine, key: 'gui', name: '@example/gui' });
  await generateVersionedAPIDocumentation(values.config, values.config.apiPackages!.map(pkg => pkg.key), values.build);
  const build: APIVersionBuilder = async (source, version, repository, kind) => {
    const available = { ...source, apiPackages: source.apiPackages!.filter(pkg => pkg.key !== 'gui') };
    const result = await values.build(available, version, repository, kind);

    return { ...result, metadata: { ...result.metadata, unavailablePackages: ['gui'] } };
  };
  const generate = () => generateVersionedAPIDocumentation(values.config, values.config.apiPackages!.map(pkg => pkg.key), build, undefined, { version: '1.2.3' });
  // Build only the runtime source; the independent components source is already complete.
  const result = await generate();

  assert.equal(result.packages, 2);
  assert.ok(result.warnings.some(warning => warning.includes('gui@1.2.3: skipped')));
  const manifest = JSON.parse(await values.manifest());
  const gui = manifest.packages.find((pkg: { key: string }) => pkg.key === 'gui');

  assert.deepEqual(gui.versions.map((item: { version: string }) => item.version), ['2.0.0']);
  assert.equal(gui.current.packageVersion, '2.0.0');
  assert.deepEqual(await inspectAPIVersionState(values.config, '1.2.3'), { status: 'complete', unavailablePackages: ['gui'] });
  const calls = values.calls.length;

  await generate();
  assert.equal(values.calls.length, calls, 'the verified unavailable package must not trigger another build');
  const tasks = await extractTranslationTasks([], values.config, { version: '1.2.3', targetLocales: 'all', dryRun: true });

  assert.ok(tasks.every(task => task.packageKey !== 'gui'));
  assert.ok((await getAPIStatus(values.config, '1.2.3')).every(item => item.translations.every(item => item.packageKey !== 'gui')));
  values.config.locales.push('ja');
  assert.equal((await synchronizeAPILocales(values.config, '1.2.3')).versions, 2);
  assert.deepEqual(await inspectAPIVersionState(values.config, '1.2.3'), { status: 'complete', unavailablePackages: ['gui'] });
});

void test('rejects omitted or conflicting package metadata without publishing partial history', async t => {
  const values = await fixture(t);
  const engine = values.config.apiPackages![0]!;

  values.config.apiPackages!.push({ ...engine, key: 'gui', name: '@example/gui' });
  for (const unavailablePackages of [undefined, ['unknown'], ['engine'], ['gui', 'gui']]) {
    await assert.rejects(generateVersionedAPIDocumentation(values.config, values.config.apiPackages!.map(pkg => pkg.key), async (source, version, repository, kind) => {
      const result = await values.build({ ...source, apiPackages: source.apiPackages!.filter(pkg => pkg.key !== 'gui') }, version, repository, kind);

      return { ...result, metadata: { ...result.metadata, ...(unavailablePackages === undefined ? {} : { unavailablePackages }) } };
    }), /Invalid generated API metadata/u);
    await assert.rejects(values.manifest(), /ENOENT/u);
  }
});

void test('does not publish a partially built manifest when another repository fails', async t => {
  const values = await fixture(t);

  await values.generate();
  const before = await values.manifest();
  const assetPath = path.join(values.config.apiDirectory, 'logo.png');
  const asset = Buffer.from([0x89, 0x50, 0xff, 0x01]);

  await writeFile(assetPath, asset);

  await assert.rejects(generateVersionedAPIDocumentation(values.config, values.keys, async (...args) => {
    if (args[2].includes('components')) { throw new Error('Second repository failed'); }

    return values.build(...args);
  }, undefined, { force: true }), /Second repository failed/u);
  assert.equal(await values.manifest(), before);
  assert.equal((await inspectAPIVersionState(values.config, '1.2.3')).status, 'complete');
  await generateVersionedAPIDocumentation(values.config, values.keys, values.build, undefined, { force: true });
  assert.deepEqual(await readFile(assetPath), asset);
});

void test('extracts and applies a translation using the independent source language', async t => {
  const values = await fixture(t);

  await values.generate();
  const [task] = await extractTranslationTasks([], values.config, { packages: ['components'] });

  assert.ok(task);
  assert.equal(task.locale, 'en');
  const input = JSON.parse(await readFile(task.taskPath, 'utf8'));
  const translationPath = path.join(path.dirname(task.taskPath), 'result.json');

  await writeFile(translationPath, JSON.stringify({ version: task.version, locale: 'en', sourceHash: input.sourceHash,
    translations: Object.fromEntries(input.fields.map((field: { key: string }) => [field.key, 'A component.'])) }));
  const source = values.config.apiPackages![1]!.source!;
  const repository = source.repository;

  source.repository = 'https://github.com/example/replaced.git';
  await assert.rejects(applyTranslationPairs([{ taskPath: task.taskPath, translationPath }], values.config), /config, or task fields changed/u);
  source.repository = repository;
  await applyTranslationPairs([{ taskPath: task.taskPath, translationPath }], values.config);
  assert.equal((await inspectAPIVersionState(values.config, '1.2.3')).status, 'complete');
  assert.equal((await getAPIStatus(values.config))[1]!.translations[0]!.status, 'complete');
});

void test('rejects unsafe root-package paths and invalid independent source declarations', async t => {
  const { input } = await fixture(t);
  const base = input.api.packages[1]!;

  assert.deepEqual(validateAPIConfig(input.api, input.locales, 'en'), []);
  for (const directory of ['..', '../package', '/tmp/package', './package', 'packages/../package']) {
    assert.ok(validateAPIConfig({ ...input.api, packages: [{ ...base, directory }] }, input.locales, 'en').length > 0);
  }
  for (const source of [{ repository: 'file:///tmp/repo', versions: ['1.2.3'] },
    { repository: 'https://github.com/example/repo.git', versions: [] },
    { ...base.source, sourceLocale: 'ja' }]) {
    assert.ok(validateAPIConfig({ ...input.api, packages: [{ ...base, source }] }, input.locales, 'en').length > 0);
  }
});

void test('supports configurations made entirely of independent sources and groups matching sources', async t => {
  const values = await fixture(t);
  const source = values.config.apiPackages![1]!.source!;

  values.config.apiPackages![0]!.source = source;
  delete values.config.apiVersions;
  assert.equal(apiSourceConfigs(values.config).length, 1);
  await values.generate();
  assert.equal(values.calls.length, 1);
  assert.equal((await inspectAPIVersionState(values.config, '1.2.3')).status, 'complete');
});

void test('builds an external root package at its tag even when a local package matches', async t => {
  const values = await fixture(t);

  await writeFile(path.join(values.root, 'package.json'), JSON.stringify({ name: '@example/components', version: '1.2.3' }));
  await generateVersionedAPIDocumentation(values.config, ['components'], (...args) => {
    assert.equal(args[3], 'tag');

    return values.build(...args);
  });
});

void test('keeps unselected version wrappers intact during a forced build', async t => {
  const values = await fixture(t);

  await values.generate();
  const wrapper = path.join(values.config.apiDirectory, 'components/1.2.3/en.api.json');

  await utimes(wrapper, 1000, 1000);
  await generateVersionedAPIDocumentation(values.config, ['engine'], values.build, undefined, { force: true });
  assert.equal((await stat(wrapper)).mtimeMs, 1000000);
});

void test('groups inherited and explicit packages with the same effective GitHub source', async t => {
  const values = await fixture(t);

  values.config.apiPackages![1]!.source = { ...values.config.apiVersions! };
  await values.generate();
  assert.equal(values.calls.length, 1);
});

void test('can rebuild one source while another still needs its locale views synchronized', async t => {
  const values = await fixture(t);

  await values.generate();
  values.config.locales.push('ja');
  await generateVersionedAPIDocumentation(values.config, ['engine'], values.build, undefined, { force: true });
  const statuses = await getAPIStatus(values.config);

  assert.deepEqual(statuses.map(item => item.generation.status), ['complete', 'locales-pending']);
});
