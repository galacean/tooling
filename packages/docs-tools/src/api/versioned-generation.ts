import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecord, parseAPIManifest } from '@galacean/docs-site';
import type { APIManifest } from '@galacean/docs-site';
import type { ResolvedDocsBuildConfig } from '../config/types';
import { assertNoSymlinkPath } from '../path-validation';
import { assembleAPIDocumentation } from './assemble';
import type { APIDocumentationMetadata } from './assemble';
import { publishGeneration, withGenerationDirectory } from './generation-output';
import { synchronizeAPILocales } from './locales';
import { readJSON, readOptionalJSON } from './read-json';
import { hasPackageSources, selectSourceBuilds } from './source-config';
import type { SourceBuild } from './source-config';
import { inspectAPIVersionState } from './versioned-state';
import type { APIVersionState } from './versioned-state';
import { compareVersions } from './versions';

export interface BuiltAPIVersion {
  metadata: APIDocumentationMetadata;
  project: Record<string, unknown>;
}

export type APIVersionBuilder = (
  config: ResolvedDocsBuildConfig,
  version: string,
  repository: string,
  source: 'tag' | 'current',
) => Promise<BuiltAPIVersion>;

export interface VersionedGenerationResult {
  packages: number;
  exports: number;
  warnings: string[];
  versionStatuses: {
    repository?: string;
    version: string;
    status: APIVersionState['status'];
    reason?: string;
  }[];
}

export interface APIGenerationOptions {
  version?: string;
  force?: boolean;
}

function latestVersion(manifest: APIManifest, versions: string[], keys: string[]): APIManifest {
  const currentVersion = [...versions].sort(compareVersions).at(-1);

  if (
    currentVersion === undefined ||
    manifest.packages.filter(pkg => keys.includes(pkg.key)).some(pkg =>
      !pkg.versions.some(item => item.version === currentVersion),
    )
  ) {
    return manifest;
  }
  const packages = manifest.packages.map(pkg => {
    if (!keys.includes(pkg.key)) { return pkg; }
    const latest = pkg.versions.find(item => item.version === currentVersion);

    if (latest === undefined) {
      throw new Error(
        `API package ${pkg.key} does not contain configured current version ${currentVersion}`,
      );
    }

    return {
      ...pkg,
      latestVersion: currentVersion,
      entries: latest.entries,
      current: { ...latest, version: 'current' as const, packageVersion: currentVersion },
    };
  });

  return parseAPIManifest({ ...manifest, packages });
}

function validateBuiltVersion(
  config: ResolvedDocsBuildConfig,
  version: string,
  built: BuiltAPIVersion,
): void {
  const configuredPackages = config.apiPackages ?? [];
  const unavailable = new Set(built.metadata.unavailablePackages ?? []);

  if (
    !/^[a-f\d]{40,64}$/iu.test(built.metadata.commit) ||
    built.metadata.generatorVersion.length === 0 ||
    unavailable.size !== (built.metadata.unavailablePackages?.length ?? 0) ||
    [...unavailable].some(key => !configuredPackages.some(pkg => pkg.key === key)) ||
    built.metadata.packages.some(pkg => unavailable.has(pkg.key)) ||
    built.metadata.packages.length + unavailable.size !== configuredPackages.length
  ) {
    throw new Error(`Invalid generated API metadata for ${version}`);
  }
  for (const configuredPackage of configuredPackages) {
    if (unavailable.has(configuredPackage.key)) { continue; }
    const generatedPackage = built.metadata.packages.find(
      item => item.key === configuredPackage.key,
    );

    if (
      generatedPackage === undefined ||
      generatedPackage.name !== configuredPackage.name ||
      generatedPackage.version !== version
    ) {
      throw new Error(
        `Generated API package set or version mismatch: ${configuredPackage.key}@${version}`,
      );
    }
  }
}

async function currentWorkspaceVersion(
  config: ResolvedDocsBuildConfig,
  configuredVersions: string[],
): Promise<string | undefined> {
  const packages = config.apiPackages ?? [];
  let version: string | undefined;

  for (const packageConfig of packages) {
    const manifest = await readOptionalJSON(
      path.join(packageConfig.directory, 'package.json'),
    );

    if (
      !isRecord(manifest) ||
      typeof manifest['version'] !== 'string'
    ) {
      return undefined;
    }
    if (!configuredVersions.includes(manifest['version'])) {
      return undefined;
    }
    if (manifest['name'] !== packageConfig.name) {
      throw new Error(
        `Package manifest does not match configured API package: ${packageConfig.key}`,
      );
    }
    if (version !== undefined && version !== manifest['version']) {
      return undefined;
    }
    version = manifest['version'];
  }

  return version;
}

async function rebuildSourceVersion(
  source: ResolvedDocsBuildConfig,
  { repository, version, versions, keys }: SourceBuild,
  workspaceRepository: string | undefined,
  manifest: APIManifest | undefined,
  buildVersion: APIVersionBuilder,
) {
  const workspaceVersion = repository === workspaceRepository
    ? await currentWorkspaceVersion(source, versions)
    : undefined;
  const built = await buildVersion(source, version, repository, version === workspaceVersion ? 'current' : 'tag');

  validateBuiltVersion(source, version, built);
  for (const pkg of manifest?.packages ?? []) {
    const prior = pkg.versions.find(item => item.version === version);

    if (keys.includes(pkg.key) && prior !== undefined && prior.commit !== built.metadata.commit) {
      throw new Error(`API version ${version} already maps to a different commit`);
    }
  }

  const availableKeys = keys.filter(key => built.metadata.unavailablePackages?.includes(key) !== true);
  const assembled = await assembleAPIDocumentation(built.project, built.metadata, source, availableKeys);

  assembled.warnings.push(...(built.metadata.unavailablePackages ?? []).map(key => `${key}@${version}: skipped because the package directory does not exist in this tag.`));

  return assembled;
}

export async function generateVersionedAPIDocumentation(
  config: ResolvedDocsBuildConfig,
  selectedPackageKeys: string[],
  buildVersion: APIVersionBuilder,
  reportStatus?: (status: VersionedGenerationResult['versionStatuses'][number]) => void,
  options: APIGenerationOptions = {},
): Promise<VersionedGenerationResult> {
  const builds = selectSourceBuilds(config, selectedPackageKeys, options.version);
  const scoped = hasPackageSources(config);
  const manifestPath = path.join(config.apiDirectory, 'manifest.json');

  await assertNoSymlinkPath(config.repositoryRoot, manifestPath);
  const raw = await readOptionalJSON(manifestPath);
  const previous = raw === undefined ? undefined : parseAPIManifest(raw);
  const configuredKeys = new Set(config.apiPackages!.map(pkg => pkg.key));
  const prunePackages = scoped && previous?.packages.some(pkg => !configuredKeys.has(pkg.key)) === true;
  const states = prunePackages ? [] : await Promise.all(builds.map(build => inspectAPIVersionState(build.config, build.version)));
  const needsStaging = prunePackages || options.force === true || states.some(state => state.status !== 'complete');
  const result: VersionedGenerationResult = { packages: 0, exports: 0, warnings: [], versionStatuses: [] };
  const wrappers = new Set<string>();

  return withGenerationDirectory(config, needsStaging, async apiDirectory => {
    let manifest = previous;

    if (prunePackages && manifest !== undefined) {
      manifest = { ...manifest, packages: manifest.packages.filter(pkg => configuredKeys.has(pkg.key)) };
      await writeFile(path.join(apiDirectory, 'manifest.json'), JSON.stringify(manifest));
    }
    for (const [index, build] of builds.entries()) {
      const { keys, repository, version } = build;
      const source = { ...build.config, apiDirectory };
      const state = states[index] ?? await inspectAPIVersionState(source, version);
      const rebuild = state.status === 'missing' || options.force === true;
      const status = {
        ...(scoped ? { repository } : {}),
        version,
        status: state.status === 'invalid' ? 'invalid' as const : rebuild ? 'missing' as const : 'complete' as const,
        ...(state.status === 'invalid' ? { reason: state.reason } : {}),
      };

      reportStatus?.(status);
      result.versionStatuses.push(status);
      if (state.status === 'invalid') {
        throw new Error(`Invalid API versions: ${version}: invalid (${state.reason})`);
      }
      if (state.status === 'locales-pending') {
        const sync = await synchronizeAPILocales(source, version);

        result.warnings.push(...sync.warnings);
      }
      if (rebuild) {
        const assembled = await rebuildSourceVersion(source, build, config.apiVersions?.repository, manifest, buildVersion);

        result.warnings.push(...assembled.warnings);
      }
      if (rebuild || state.status === 'locales-pending') {
        const finalState = await inspectAPIVersionState(source, version);

        if (finalState.status !== 'complete') {
          throw new Error(`API version ${version} remains incomplete: ${finalState.status === 'invalid' ? finalState.reason : finalState.status}`);
        }
        manifest = parseAPIManifest(await readJSON(path.join(apiDirectory, 'manifest.json')));
        for (const key of keys) {
          if (finalState.unavailablePackages?.includes(key) === true) { continue; }
          for (const locale of config.locales) {
            wrappers.add(path.join(key, version, `${locale}.api.json`));
          }
        }
      }
    }

    if (manifest === undefined) {
      throw new Error('Complete API versions require an API manifest');
    }
    for (const build of builds) {
      manifest = latestVersion(manifest, build.versions, build.keys);
      for (const pkg of manifest.packages.filter(pkg => build.keys.includes(pkg.key))) {
        const item = pkg.versions.find(item => item.version === build.version);

        if (item === undefined) { continue; }
        result.packages++;
        const entries = item.entries;

        result.exports += entries.reduce((sum, entry) => sum + entry.symbols.length, 0);
      }
    }
    await publishGeneration(config, apiDirectory, { wrappers, force: options.force === true, manifest, previous });

    return result;
  });
}
