import { cp, link, lstat, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { APIManifest } from '@galacean/docs-site';
import { writeFileAtomically } from '../atomic-write';
import type { ResolvedDocsBuildConfig } from '../config/types';
import { assertNoSymlinkPath } from '../path-validation';
import { getErrorCode, readJSON } from './read-json';
import { resolveAPISnapshotReference } from './snapshot-reference';

type OutputConfig = Pick<ResolvedDocsBuildConfig, 'repositoryRoot' | 'apiDirectory'>;

async function copyAPIData(directory: string, staged: string): Promise<void> {
  try {
    await lstat(directory);
  } catch (error) {
    if (getErrorCode(error) === 'ENOENT') {
      return;
    }
    throw error;
  }
  await cp(directory, staged, {
    recursive: true,
    filter: async filename => {
      if ((await lstat(filename)).isSymbolicLink()) {
        throw new Error(`Symlink in staged API data is not allowed: ${filename}`);
      }

      return true;
    },
  });
}

async function publishImmutableFile(
  source: string,
  target: string,
): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await link(source, target);
  } catch (error) {
    if (getErrorCode(error) !== 'EEXIST') {
      throw error;
    }
    const [existing, staged] = await Promise.all([
      readFile(target),
      readFile(source),
    ]);

    if (!existing.equals(staged)) {
      throw new Error(`Refusing to overwrite existing API data: ${target}`, {
        cause: error,
      });
    }
  }
}

export async function withGenerationDirectory<T>(
  config: OutputConfig,
  needsStaging: boolean,
  generate: (apiDirectory: string) => Promise<T>,
): Promise<T> {
  if (!needsStaging) {
    return generate(config.apiDirectory);
  }
  const root = path.join(config.repositoryRoot, 'tmp/docs-tools/api-build');

  await mkdir(root, { recursive: true });
  const staging = await mkdtemp(path.join(root, 'assembly-'));

  try {
    const apiDirectory = path.join(staging, 'data/api');

    await mkdir(apiDirectory, { recursive: true });
    await copyAPIData(config.apiDirectory, apiDirectory);

    return await generate(apiDirectory);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function publishGeneration(
  config: OutputConfig,
  stagedDirectory: string,
  { wrappers, force, manifest, previous }: {
    wrappers: ReadonlySet<string>;
    force: boolean;
    manifest: APIManifest;
    previous: APIManifest | undefined;
  },
): Promise<void> {
  const snapshots = new Set<string>();
  const dataRoot = path.dirname(stagedDirectory);

  for (const relative of wrappers) {
    const reference = await readJSON(path.join(stagedDirectory, relative));
    const snapshot = resolveAPISnapshotReference(dataRoot, reference);

    if (snapshot === undefined || path.dirname(snapshot) !== path.join(stagedDirectory, 'snapshots')) {
      throw new Error(`Invalid staged API snapshot reference: ${relative}`);
    }
    snapshots.add(path.relative(stagedDirectory, snapshot));
  }
  for (const relative of snapshots) {
    const target = path.join(config.apiDirectory, relative);

    await assertNoSymlinkPath(config.repositoryRoot, target);
    await publishImmutableFile(path.join(stagedDirectory, relative), target);
  }
  for (const relative of wrappers) {
    const target = path.join(config.apiDirectory, relative);
    const staged = path.join(stagedDirectory, relative);

    await assertNoSymlinkPath(config.repositoryRoot, target);
    if (force) {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFileAtomically(target, await readFile(staged, 'utf8'));
    } else {
      await publishImmutableFile(staged, target);
    }
  }
  if (JSON.stringify(manifest) !== JSON.stringify(previous)) {
    const manifestPath = path.join(config.apiDirectory, 'manifest.json');

    await writeFileAtomically(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  const legacy = path.join(config.apiDirectory, 'version-sources.json');

  await assertNoSymlinkPath(config.repositoryRoot, legacy);
  await rm(legacy, { force: true });
}
