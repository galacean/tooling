import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import {
  applyTranslationPairs,
  extractTranslationTasks,
  generateAPIDocumentation,
  generateVersionedAPIDocumentation,
  inspectAPIVersionState,
  synchronizeAPILocales,
} from '@galacean/docs-tools';
import type { ResolvedDocsBuildConfig } from '@galacean/docs-tools';

async function fixture() {
  const repositoryRoot = await mkdtemp(
    path.join(os.tmpdir(), 'docs-api-version-state-'),
  );
  const apiDirectory = path.join(repositoryRoot, 'site/data/api');
  const version = '1.2.3';
  const commit = 'a'.repeat(40);
  const modelHash = 'b'.repeat(64);
  const packages = [
    { key: 'first', name: '@example/first' },
    { key: 'second', name: '@example/second' },
  ];
  const config: ResolvedDocsBuildConfig = {
    repositoryRoot,
    configPath: path.join(repositoryRoot, 'site/docs.config.json'),
    sourceLocale: 'en',
    locales: ['en', 'zh-CN'],
    apiDirectory,
    apiVersions: {
      repository: 'https://github.com/example/project.git',
      versions: ['1.2.3'],
    },
    manualDirectory: path.join(repositoryRoot, 'site/data/manual'),
    apiTranslationDirectory: path.join(
      repositoryRoot,
      'tmp/docs-tools/api-translation',
    ),
    apiPackages: packages.map(pkg => ({
      ...pkg,
      directory: path.join(repositoryRoot, 'packages', pkg.key),
      tsconfig: path.join(repositoryRoot, 'packages', pkg.key, 'tsconfig.json'),
      entries: [],
    })),
  };

  async function writeJSON(filename: string, value: unknown): Promise<void> {
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(filename, `${JSON.stringify(value)}\n`);
  }

  const entries = [{
    key: 'root', source: 'src/index.ts', types: 'dist/index.d.ts', id: 1,
    symbols: [{ name: 'Widget', id: 2, kind: 256 }],
  }];

  for (const locale of config.locales) {
    const snapshot = {
      id: 1, name: 'Fixture', kind: 1, variant: 'project', schemaVersion: '2.0', flags: {},
      symbolIdMap: {}, files: { entries: {}, reflections: {} },
      children: [{
        id: 2, name: 'Widget', kind: 256, variant: 'declaration', flags: {},
        comment: { summary: [{ kind: 'text', text: 'A widget.' }], sourceLocale: 'en' },
      }],
      locale,
      apiSnapshot: {
        commit,
        generatorVersion: '0.28.20',
        snapshot: modelHash,
        packages: packages.map((pkg, index) => ({ ...pkg, version, entries: index === 0 ? entries : [] })),
      },
    };
    const contents = `${JSON.stringify(snapshot)}\n`;
    const contentHash = createHash('sha256').update(contents).digest('hex');
    const snapshotReference = `api/snapshots/${contentHash}.api.json`;

    await writeJSON(path.join(repositoryRoot, 'site/data', snapshotReference), snapshot);
    for (const pkg of packages) {
      await writeJSON(
        path.join(apiDirectory, pkg.key, version, `${locale}.api.json`),
        { $ref: snapshotReference },
      );
    }
  }
  const versionRecords = packages.map((pkg, index) => {
    const json = config.locales.reduce<Record<string, string>>(
      (result, locale) => {
        result[locale] = `api/${pkg.key}/${version}/${locale}.api.json`;

        return result;
      },
      {},
    );
    const record = {
      source: { repository: 'https://github.com/example/project.git' },
      version,
      snapshot: modelHash,
      commit,
      entries: index === 0 ? entries : [],
      json,
    };

    return {
      key: pkg.key,
      name: pkg.name,
      latestVersion: version,
      entries: index === 0 ? entries : [],
      current: { ...record, version: 'current', packageVersion: version },
      versions: [record],
    };
  });

  await writeJSON(path.join(apiDirectory, 'manifest.json'), {
    schemaVersion: 2,
    defaultVersion: 'current',
    packages: versionRecords,
  });

  return { repositoryRoot, apiDirectory, config, version };
}

void test('marks a version missing when no API manifest exists', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  await rm(values.apiDirectory, { recursive: true, force: true });

  assert.deepEqual(await inspectAPIVersionState(values.config, values.version), {
    status: 'missing',
  });
});

void test('marks a version missing when it is absent from the API manifest', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  assert.deepEqual(await inspectAPIVersionState(values.config, '1.2.4'), {
    status: 'missing',
  });
});

void test('accepts a complete, hash-valid version shared by every package locale', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );

  assert.deepEqual(await inspectAPIVersionState(values.config, values.version), {
    status: 'complete',
  });
});

void test('does not treat a lost manifest package as intentionally unavailable', async t => {
  const values = await fixture();

  t.onTestFinished(() => rm(values.repositoryRoot, { recursive: true, force: true }));
  const filename = path.join(values.apiDirectory, 'manifest.json');
  const manifest = JSON.parse(await readFile(filename, 'utf8'));

  manifest.packages.pop();
  await writeFile(filename, JSON.stringify(manifest));
  const state = await inspectAPIVersionState(values.config, values.version);

  assert.equal(state.status, 'invalid');
  assert.match(state.reason, /package set is incomplete/u);
});

void test('rejects package versions that map to different commits', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  const manifestPath = path.join(values.apiDirectory, 'manifest.json');
  const manifest = JSON.parse(
    await (await import('node:fs/promises')).readFile(manifestPath, 'utf8'),
  ) as {
    packages: {
      versions: { version: string; commit: string }[];
      current: { commit: string };
    }[];
  };
  const secondPackage = manifest.packages[1];
  const secondVersion = secondPackage?.versions.find(
    item => item.version === values.version,
  );

  assert.ok(secondPackage);
  assert.ok(secondVersion);
  secondVersion.commit = 'c'.repeat(40);
  secondPackage.current.commit = secondVersion.commit;
  await (await import('node:fs/promises')).writeFile(
    manifestPath,
    `${JSON.stringify(manifest)}\n`,
  );

  const state = await inspectAPIVersionState(values.config, values.version);

  assert.equal(state.status, 'invalid');
  assert.match(state.reason, /commit does not match other API packages/u);
});

void test('accepts a complete version when configured packages are reordered', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  values.config.apiPackages?.reverse();

  assert.equal(
    (await inspectAPIVersionState(values.config, values.version)).status,
    'complete',
  );
});

void test('skips all build dependencies for a complete configured version', async t => {
  const values = await fixture();
  const legacySourcesPath = path.join(
    values.apiDirectory,
    'version-sources.json',
  );
  let buildCalled = false;

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  await writeFile(legacySourcesPath, 'invalid legacy audit');
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: [values.version],
  };

  const result = await generateAPIDocumentation(values.config, undefined, {
    buildDeclarations: async () => {
      buildCalled = true;
      throw new Error('complete versions must not build');
    },
    convert: async () => {
      throw new Error('complete versions must not run TypeDoc');
    },
    getCommit: () => 'a'.repeat(40),
    generatorVersion: async () => '0.28.20',
  });

  assert.equal(buildCalled, false);
  assert.deepEqual(result.versionStatuses, [
    { version: values.version, status: 'complete' },
  ]);
  await assert.rejects(
    (await import('node:fs/promises')).readFile(legacySourcesPath),
    { code: 'ENOENT' },
  );
});

void test('defaults to the latest configured version and ignores missing history', async t => {
  const values = await fixture();
  let buildCalled = false;

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: ['1.2.2', values.version],
  };

  values.config.locales.push('ja');
  const result = await generateVersionedAPIDocumentation(
    values.config,
    values.config.apiPackages!.map(pkg => pkg.key),
    async () => {
      buildCalled = true;
      throw new Error('missing history must not be built by default');
    },
  );

  assert.equal(buildCalled, false);
  assert.deepEqual(result.versionStatuses, [
    { version: values.version, status: 'complete' },
  ]);
});

void test('allows explicit generation of a configured historical version', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: ['1.2.2', values.version],
  };

  await assert.rejects(
    generateVersionedAPIDocumentation(
      values.config,
      values.config.apiPackages!.map(pkg => pkg.key),
      async (_config, version) => {
        assert.equal(version, '1.2.2');
        throw new Error('historical version selected');
      },
      undefined,
      { version: '1.2.2' },
    ),
    /historical version selected/u,
  );
});

void test('force reruns a complete selected version without weakening invalid-state checks', async t => {
  const values = await fixture();
  let buildCalled = false;

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: [values.version],
  };

  await assert.rejects(
    generateVersionedAPIDocumentation(
      values.config,
      values.config.apiPackages!.map(pkg => pkg.key),
      async () => {
        buildCalled = true;
        throw new Error('forced build reached');
      },
      undefined,
      { force: true },
    ),
    /forced build reached/u,
  );

  assert.equal(buildCalled, true);
});

void test('builds a missing version in staging and commits the manifest', async t => {
  const values = await fixture();
  const version = '1.2.4';
  const commit = 'c'.repeat(40);
  let buildCount = 0;
  const reportedStatuses: string[] = [];

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  await rm(values.apiDirectory, { recursive: true, force: true });
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: [version],
  };
  const packages = values.config.apiPackages!.map(pkg => ({
    key: pkg.key,
    name: pkg.name,
    version,
    entries: [],
  }));
  const project = {
    id: 1,
    name: 'Fixture',
    kind: 1,
    variant: 'project',
    flags: {},
    symbolIdMap: {},
    files: { entries: {}, reflections: {} },
    children: [],
  };

  const result = await generateVersionedAPIDocumentation(
    values.config,
    values.config.apiPackages!.map(pkg => pkg.key),
    async () => {
      buildCount += 1;

      return {
        metadata: {
          commit,
          generatorVersion: '0.28.20',
          sourceHash: 'd'.repeat(64),
          packages,
        },
        project,
      };
    },
    status => reportedStatuses.push(`${status.version}:${status.status}`),
  );
  const manifest = JSON.parse(
    await (await import('node:fs/promises')).readFile(
      path.join(values.apiDirectory, 'manifest.json'),
      'utf8',
    ),
  ) as { packages: { current: { packageVersion: string } }[] };

  assert.equal(buildCount, 1);
  assert.deepEqual(result.versionStatuses, [{ version, status: 'missing' }]);
  assert.deepEqual(reportedStatuses, [`${version}:missing`]);
  assert.ok(manifest.packages.every(pkg => pkg.current.packageVersion === version));
  await assert.rejects(
    (await import('node:fs/promises')).readFile(
      path.join(values.apiDirectory, 'version-sources.json'),
    ),
    { code: 'ENOENT' },
  );
});

void test('rejects a snapshot whose content does not match its address', async t => {
  const values = await fixture();

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  const snapshotDirectory = path.join(values.repositoryRoot, 'site/data/api/snapshots');
  const snapshotFiles = (await import('node:fs/promises')).readdir(snapshotDirectory);
  const [snapshotFilename] = await snapshotFiles;

  if (snapshotFilename === undefined) {
    throw new Error('Expected fixture snapshot');
  }
  await writeFile(path.join(snapshotDirectory, snapshotFilename), 'corrupt\n');

  const state = await inspectAPIVersionState(values.config, values.version);

  assert.equal(state.status, 'invalid');
  assert.match(state.reason, /snapshot hash is invalid/u);
});

void test('leaves published API data unchanged when a missing tag build fails', async t => {
  const values = await fixture();
  const manifestPath = path.join(values.apiDirectory, 'manifest.json');
  const manifestBefore = await (await import('node:fs/promises')).readFile(
    manifestPath,
    'utf8',
  );

  t.onTestFinished(() =>
    rm(values.repositoryRoot, { recursive: true, force: true }),
  );
  values.config.apiVersions = {
    repository: 'https://github.com/example/project.git',
    versions: [values.version, '1.2.4'],
  };

  values.config.locales.push('ja');
  await assert.rejects(
    generateVersionedAPIDocumentation(
      values.config,
      values.config.apiPackages!.map(pkg => pkg.key),
      async () => {
        throw new Error('tag unavailable');
      },
    ),
    /tag unavailable/u,
  );

  assert.equal(await (await import('node:fs/promises')).readFile(manifestPath, 'utf8'), manifestBefore);
});

void test('adds language views from verified models without rebuilding source versions', async t => {
  const values = await fixture();

  t.onTestFinished(() => rm(values.repositoryRoot, { recursive: true, force: true }));
  values.config.locales = ['en', 'zh-CN', 'zh-TW', 'ja', 'ar', 'th'];
  const state = await inspectAPIVersionState(values.config, values.version);

  assert.equal(state.status, 'locales-pending');
  const result = await synchronizeAPILocales(values.config);

  assert.equal(result.versions, 1);
  assert.equal((await inspectAPIVersionState(values.config, values.version)).status, 'complete');
  assert.equal((await synchronizeAPILocales(values.config)).versions, 0);
  values.config.locales = ['en', 'ja'];
  await synchronizeAPILocales(values.config);
  assert.equal((await inspectAPIVersionState(values.config, values.version)).status, 'complete');
});

void test('language expansion does not mask existing snapshot corruption', async t => {
  const values = await fixture();

  t.onTestFinished(() => rm(values.repositoryRoot, { recursive: true, force: true }));
  const { readdir } = await import('node:fs/promises');
  const snapshots = path.join(values.apiDirectory, 'snapshots');
  const [filename] = await readdir(snapshots);

  assert.ok(filename);
  await writeFile(path.join(snapshots, filename), 'corrupt');
  values.config.locales.push('ja');
  await assert.rejects(synchronizeAPILocales(values.config), /snapshot hash is invalid/u);
});

void test('preserves applied API translations across locale expansion and removal', async t => {
  const { config, version, repositoryRoot, apiDirectory } = await fixture();

  t.onTestFinished(() => rm(repositoryRoot, { recursive: true, force: true }));
  const [task] = await extractTranslationTasks([], config, { packages: ['first'] });

  assert.ok(task);
  const input = JSON.parse(await readFile(task.taskPath, 'utf8')) as { sourceHash: string; fields: { key: string }[] };
  const translationPath = path.join(path.dirname(task.taskPath), 'result.json');

  await writeFile(translationPath, JSON.stringify({
    version, sourceHash: input.sourceHash, locale: 'zh-CN',
    translations: Object.fromEntries(input.fields.map(field => [field.key, '一个组件。'])),
  }));
  await applyTranslationPairs([{ taskPath: task.taskPath, translationPath }], config);
  assert.deepEqual(await inspectAPIVersionState(config, version), { status: 'complete' });
  const wrapper = path.join(apiDirectory, 'first', version, 'zh-CN.api.json');
  const translated = await readFile(wrapper, 'utf8');

  config.locales = ['ja', 'zh-CN', 'en'];
  await synchronizeAPILocales(config);
  assert.deepEqual(await inspectAPIVersionState(config, version), { status: 'complete' });
  config.locales = ['en', 'zh-CN'];
  await synchronizeAPILocales(config);
  assert.deepEqual(await inspectAPIVersionState(config, version), { status: 'complete' });
  assert.equal(await readFile(wrapper, 'utf8'), translated);
});

void test('force advances version wrappers to a new immutable snapshot for the same commit', async t => {
  const values = await fixture();

  t.onTestFinished(() => rm(values.repositoryRoot, { recursive: true, force: true }));
  const wrapper = path.join(values.apiDirectory, 'first', values.version, 'en.api.json');
  const before = await readFile(wrapper, 'utf8');
  const previousRef = JSON.parse(before).$ref as string;
  const previousSnapshot = await readFile(path.resolve(values.apiDirectory, '..', previousRef), 'utf8');
  const assetPath = path.join(values.apiDirectory, 'logo.png');
  const asset = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

  await writeFile(assetPath, asset);

  await generateVersionedAPIDocumentation(values.config, ['first', 'second'], async () => ({
    metadata: {
      commit: 'a'.repeat(40), generatorVersion: '0.28.20', sourceHash: 'd'.repeat(64),
      packages: values.config.apiPackages!.map(pkg => ({ key: pkg.key, name: pkg.name, version: values.version, entries: [] })),
    },
    project: {
      schemaVersion: '2.0', id: 1, name: 'Regenerated', kind: 1, variant: 'project', flags: {},
      symbolIdMap: {}, files: { entries: {}, reflections: {} }, children: [],
    },
  }), undefined, { force: true });
  assert.notEqual(await readFile(wrapper, 'utf8'), before);
  assert.deepEqual(await readFile(assetPath), asset);
  assert.equal(await readFile(path.resolve(values.apiDirectory, '..', previousRef), 'utf8'), previousSnapshot);
  assert.deepEqual(await inspectAPIVersionState(values.config, values.version), { status: 'complete' });
});
