import type { ResolvedDocsBuildConfig } from '../config/types';
import { compareVersions, parseAPIVersionManifest } from './versions';

type SourceConfig = Pick<ResolvedDocsBuildConfig,
  'apiPackages' | 'apiVersions' | 'sourceLocale' | 'sourceLinkTemplate' | 'apiManifestPackageKeys'>;

export function hasPackageSources(config: Pick<SourceConfig, 'apiPackages'>): boolean {
  return config.apiPackages?.some(pkg => pkg.source !== undefined) === true;
}

export function apiSourceConfigs<T extends SourceConfig>(config: T, version?: string): T[] {
  if (!config.apiPackages || !hasPackageSources(config)) {
    return [config];
  }
  const groups = new Map<string, T>();
  const manifestKeys = config.apiManifestPackageKeys ?? config.apiPackages.map(pkg => pkg.key);

  for (const pkg of config.apiPackages) {
    const source = pkg.source ?? config.apiVersions;

    if (source === undefined) {
      throw new Error(`Missing API repository and versions for package: ${pkg.key}`);
    }
    const sourceLocale = pkg.source?.sourceLocale ?? config.sourceLocale;
    const sourceLinkTemplate = pkg.source === undefined
      ? config.sourceLinkTemplate
      : pkg.source.sourceLinkTemplate;

    if (version !== undefined && !source.versions.includes(version)) {
      continue;
    }
    const versions = [...source.versions].sort(compareVersions);
    const effectiveTemplate = sourceLinkTemplate ?? githubSourceLinkTemplate(source.repository);
    const identity = JSON.stringify([source.repository, versions, sourceLocale, effectiveTemplate]);
    let group = groups.get(identity);

    if (group === undefined) {
      group = {
        ...config,
        apiVersions: { repository: source.repository, versions },
        sourceLocale,
        sourceLinkTemplate: effectiveTemplate,
        apiPackages: [],
        apiManifestPackageKeys: manifestKeys,
      };
      groups.set(identity, group);
    }
    const { source: _source, ...packageConfig } = pkg;

    group.apiPackages!.push(packageConfig);
  }

  return [...groups.values()];
}

export function selectedAPISources(config: ResolvedDocsBuildConfig, version?: string): ResolvedDocsBuildConfig[] {
  const sources = apiSourceConfigs(config, version);

  if (sources.length === 0) {
    throw new Error(`API version is not configured: ${version}`);
  }

  return sources;
}

export function githubSourceLinkTemplate(repository: string): string | undefined {
  const url = new URL(repository);

  return url.origin === 'https://github.com'
    ? `${url.origin}${url.pathname.replace(/\/$/u, '').replace(/\.git$/u, '')}/blob/{commit}/{path}#L{line}`
    : undefined;
}

export interface SourceBuild {
  config: ResolvedDocsBuildConfig;
  repository: string;
  versions: string[];
  version: string;
  keys: string[];
}

export function selectSourceBuilds(config: ResolvedDocsBuildConfig, selectedKeys: string[], version?: string): SourceBuild[] {
  const packages = config.apiPackages ?? [];
  const selected = new Set(selectedKeys);

  if (packages.length === 0) {
    throw new Error('site config must declare api.packages before API generation');
  }
  if (selected.size !== selectedKeys.length || selectedKeys.some(key => !packages.some(pkg => pkg.key === key))) {
    throw new Error('API generation selected unknown or duplicate package keys');
  }

  if (config.apiVersions === undefined && packages.some(pkg => pkg.source === undefined)) {
    throw new Error('api generate requires api.repository and api.versions configuration');
  }
  const builds: SourceBuild[] = [];

  for (const source of apiSourceConfigs(config, version)) {
    const keys = source.apiPackages!.map(pkg => pkg.key);

    if (!keys.some(key => selected.has(key))) {
      continue;
    }
    if (keys.some(key => !selected.has(key))) {
      throw new Error('Versioned API generation must include every configured package sharing the source');
    }
    const { repository, versions } = parseAPIVersionManifest(source.apiVersions);
    const selectedVersion = version ?? [...versions].sort(compareVersions).at(-1)!;

    if (!versions.includes(selectedVersion)) {
      throw new Error(`API version is not configured: ${selectedVersion}`);
    }
    builds.push({ config: source, repository, versions, version: selectedVersion, keys });
  }
  if (builds.length === 0) {
    throw new Error(`API version is not configured: ${version ?? '(none)'}`);
  }

  return builds;
}
