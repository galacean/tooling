import { apiSourceConfigs, hasPackageSources } from './source-config';
import { selectTargetLocales, validateSourceSelection } from '../translations/selection';
import type { TranslationSelectionOptions } from '../translations/selection';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { APIManifest } from '@galacean/docs-site';
import { isRecord, parseAPIManifest, parseProject } from '@galacean/docs-site';
import { assertNoSymlinkPath, isSafeRelativePath, isWithin } from '../path-validation';
import type { ResolvedDocsBuildConfig } from '../config/types';
import { readAPITranslationArchive, reusableAPITranslations } from './translation-archive';
import { readJSON } from './read-json';
import { sourceProject } from './snapshot';
import {
  buildTranslationSource,
  contentHash,
  validateTranslation,
} from './translations';
import type { DocumentationPackage, TranslationSource } from './translations';
import { compareVersions, parseVersion } from './versions';
import { readAPISnapshot } from './snapshot-reference';
import { inspectAPIVersionState } from './versioned-state';

type ExtractConfig = Pick<
  ResolvedDocsBuildConfig,
  | 'repositoryRoot'
  | 'sourceLocale'
  | 'locales'
  | 'apiDirectory'
  | 'apiTranslationDirectory'
  | 'apiVersions'
  | 'apiPackages'
  | 'sourceLinkTemplate'
  | 'apiManifestPackageKeys'
>;

export interface ExtractedTranslationTask {
  taskPath: string;
  targetPath: string;
  packageKey: string;
  version: string;
  locale: string;
  fields: number;
}

export interface TranslationInput {
  sourceLocale: string;
  locale: string;
  version: string;
  packageKey: string;
  packageName: string;
  sourcePath: string;
  targetPath: string;
  sourceHash: string;
  targetHash: string;
  targetSnapshotPath: string;
  configHash: string;
  fields: { key: string; sourceText: string; tokens: unknown[] }[];
  project: Record<string, unknown>;
  targetProject: Record<string, unknown>;
  apiSnapshot: Record<string, unknown>;
  translationSource: TranslationSource;
}

export interface ExtractOptions extends TranslationSelectionOptions {
  version?: string;
  locale?: string;
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export async function loadTranslationInput(
  targetFile: string,
  config: ExtractConfig,
): Promise<TranslationInput> {
  const targetPath = path.resolve(config.repositoryRoot, targetFile);
  const relativePath = path.relative(config.apiDirectory, targetPath);
  const segments = relativePath.split(path.sep);
  const localeMatch = /^([a-z]{2,8}(?:-[A-Za-z0-9]+)*)\.api\.json$/u.exec(
    path.basename(targetPath),
  );

  if (
    !isWithin(config.apiDirectory, targetPath, 'descendant') ||
    segments.length !== 3 ||
    localeMatch?.[1] === undefined ||
    segments[0] === undefined ||
    segments[1] === undefined
  ) {
    throw new Error(
      `Expected <package-key>/<SemVer>/<locale>.api.json under ${config.apiDirectory}: ${targetFile}`,
    );
  }
  const [packageKey, version] = segments;

  const pkg = config.apiPackages?.find(pkg => pkg.key === packageKey);
  const sourceLocale = pkg?.source?.sourceLocale ?? config.sourceLocale;
  const repository = (pkg?.source ?? config.apiVersions)?.repository;
  const locale = localeMatch[1];

  parseVersion(version);
  if (locale === sourceLocale || !config.locales.includes(locale)) {
    throw new Error(
      `Target locale must be configured and differ from sourceLocale: ${locale}`,
    );
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(packageKey)) {
    throw new Error(`Invalid API package key in snapshot path: ${packageKey}`);
  }

  const sourcePath = path.join(
    path.dirname(targetPath),
    `${sourceLocale}.api.json`,
  );

  const dataRoot = path.dirname(config.apiDirectory);
  const [sourceData, targetData] = await Promise.all([
    readAPISnapshot(sourcePath, dataRoot, config.repositoryRoot),
    readAPISnapshot(targetPath, dataRoot, config.repositoryRoot),
  ]);
  const sourceSnapshot = sourceData.value;
  const targetSnapshot = targetData.value;

  if (
    !isRecord(sourceSnapshot) ||
    sourceSnapshot['locale'] !== sourceLocale ||
    !isRecord(sourceSnapshot['apiSnapshot'])
  ) {
    throw new Error(`Invalid source API snapshot: ${sourcePath}`);
  }
  const apiSnapshot = sourceSnapshot['apiSnapshot'];
  const packages = apiSnapshot['packages'];

  if (!isUnknownArray(packages)) {
    throw new Error(`Invalid source API snapshot: ${sourcePath}`);
  }
  if (
    !isRecord(targetSnapshot) ||
    targetSnapshot['locale'] !== locale ||
    JSON.stringify(targetSnapshot['apiSnapshot']) !==
      JSON.stringify(sourceSnapshot['apiSnapshot'])
  ) {
    throw new Error(`Target snapshot does not match its source: ${targetPath}`);
  }
  const packageValue = packages.find(
    item => isRecord(item) && item['key'] === packageKey,
  );

  if (
    !isRecord(packageValue) ||
    packageValue['version'] !== version ||
    typeof packageValue['name'] !== 'string' ||
    !Array.isArray(packageValue['entries'])
  ) {
    throw new Error(
      `API package metadata does not match snapshot path: ${packageKey}/${version}`,
    );
  }
  const documentationPackages = (
    packages as unknown as DocumentationPackage[]
  ).filter(pkg => pkg.key === packageKey);
  const project = parseProject<Record<string, unknown>>(
    sourceProject(sourceSnapshot),
    value => typeof value === 'string' && config.locales.includes(value),
  );
  const targetProjectValue = structuredClone(targetSnapshot);

  delete targetProjectValue['locale'];
  delete targetProjectValue['apiSnapshot'];
  const targetProject = parseProject<Record<string, unknown>>(
    targetProjectValue,
    value => typeof value === 'string' && config.locales.includes(value),
  );
  const translationSource = buildTranslationSource(
    project,
    documentationPackages,
    { sourceLocale },
  );
  const relativeTargetPath = path
    .relative(config.apiDirectory, targetPath)
    .split(path.sep)
    .join('/');
  const relativeSourcePath = path
    .relative(config.apiDirectory, sourcePath)
    .split(path.sep)
    .join('/');

  if (repository === undefined) {
    throw new Error('API translation requires repository and versions configuration');
  }
  const configHash = contentHash({
    repository,
    sourceLocale,
    locales: config.locales,
    apiDirectory: path
      .relative(config.repositoryRoot, config.apiDirectory)
      .split(path.sep)
      .join('/'),
  });

  return {
    sourceLocale,
    locale,
    version,
    packageKey,
    packageName: packageValue['name'],
    sourcePath: relativeSourcePath,
    targetPath: relativeTargetPath,
    sourceHash: translationSource.sourceHash,
    targetHash: createHash('sha256').update(targetData.text).digest('hex'),
    targetSnapshotPath: targetData.resolvedPath,
    configHash,
    fields: translationSource.fields
      .filter(field => field.sourceLocale !== locale)
      .map(({ key, sourceText, tokens, sourceLocale }) => ({ key, sourceText, tokens, sourceLocale })),
    project,
    targetProject,
    apiSnapshot,
    translationSource,
  };
}

async function selectSourceTargets(
  config: ExtractConfig,
  manifest: APIManifest,
  options: ExtractOptions,
): Promise<string[]> {
  const versions = config.apiVersions?.versions;

  if (versions === undefined || versions.length === 0) {
    throw new Error('api extract requires api.repository and api.versions');
  }
  const version = options.version ?? [...versions].sort(compareVersions).at(-1);

  if (version === undefined || !versions.includes(version)) {
    throw new Error(`API version is not configured: ${version ?? '(none)'}`);
  }
  const locales = selectTargetLocales(config.locales, config.sourceLocale, {
    ...options, ...(options.locale === undefined ? {} : { targetLocales: [options.locale] }),
  });

  if (
    locales.some(
      locale => locale === config.sourceLocale || !config.locales.includes(locale),
    )
  ) {
    throw new Error('api extract locale must be a configured target locale');
  }
  const dataRoot = path.dirname(config.apiDirectory);
  const packageKeys = config.apiPackages?.map(pkg => pkg.key) ??
    manifest.packages.map(pkg => pkg.key);

  const selectedTargetFiles: string[] = [];
  const state = await inspectAPIVersionState(config, version);
  const unavailable = state.status === 'complete' || state.status === 'locales-pending'
    ? state.unavailablePackages ?? [] : [];

  for (const packageKey of packageKeys.filter(key => options.packages === undefined || options.packages.includes(key))) {
    const packageVersion = manifest.packages
      .find(pkg => pkg.key === packageKey)
      ?.versions.find(item => item.version === version);

    if (packageVersion === undefined) {
      if (unavailable.includes(packageKey)) { continue; }
      throw new Error(`API manifest does not contain ${packageKey}@${version}`);
    }
    for (const locale of locales) {
      const relativePath = packageVersion.json[locale];

      if (relativePath === undefined || !isSafeRelativePath(relativePath)) {
        throw new Error(
          `API manifest is missing a safe ${locale} path for ${packageKey}@${version}`,
        );
      }
      const targetPath = path.resolve(dataRoot, relativePath);
      const relativeTarget = path.relative(dataRoot, targetPath);

      if (
        relativeTarget === '..' ||
        relativeTarget.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativeTarget)
      ) {
        throw new Error(`API manifest path leaves data directory: ${relativePath}`);
      }
      selectedTargetFiles.push(targetPath);
    }
  }

  return selectedTargetFiles;
}

export async function extractTranslationTasks(
  targetFiles: string[],
  config: ExtractConfig,
  options: ExtractOptions = {},
): Promise<ExtractedTranslationTask[]> {
  if (options.locale !== undefined && options.targetLocales !== undefined) {
    throw new Error('--locale and --target-locales cannot be combined');
  }
  if (options.collections !== undefined || options.pages !== undefined) {
    throw new Error('API extraction does not accept manual collection/page filters');
  }
  const sources = apiSourceConfigs(config, options.version);

  validateSourceSelection(sources.map(source => source.sourceLocale), options.sourceLocale);
  let selectedTargetFiles = targetFiles;

  if (targetFiles.length === 0) {
    if (sources.length === 0) {
      throw new Error('No API source matches the requested selection');
    }
    const manifest = parseAPIManifest(await readJSON(path.join(config.apiDirectory, 'manifest.json')));
    const packageKeys = (config.apiPackages ?? manifest.packages).map(pkg => pkg.key);

    if (options.packages?.some(key => !packageKeys.includes(key)) === true) {
      throw new Error('Unknown API package selection');
    }
    const selected = sources.filter(source =>
      (options.sourceLocale === undefined || options.sourceLocale === 'all' || options.sourceLocale === source.sourceLocale) &&
      (options.packages === undefined || (source.apiPackages ?? manifest.packages).some(pkg => options.packages!.includes(pkg.key))),
    );

    if (selected.length === 0) {
      throw new Error('No API source matches the requested selection');
    }
    selectedTargetFiles = (await Promise.all(selected.map(source => selectSourceTargets(source, manifest, options)))).flat();
  }
  const inputs = await Promise.all(
    selectedTargetFiles.map(targetFile => loadTranslationInput(targetFile, config)),
  );
  const seenTargets = new Set<string>();
  const pendingInputs: TranslationInput[] = [];
  const reusableByTarget = new Map<string, Record<string, string>>();

  for (const input of inputs) {
    if (targetFiles.length > 0 && hasPackageSources(config)) {
      if (config.apiPackages?.some(pkg => pkg.key === input.packageKey) !== true) {
        throw new Error(`Unknown API package selection: ${input.packageKey}`);
      }
      if ((options.packages !== undefined && !options.packages.includes(input.packageKey)) ||
        (options.sourceLocale !== undefined && options.sourceLocale !== 'all' && options.sourceLocale !== input.sourceLocale) ||
        (options.version !== undefined && options.version !== input.version)) {
        continue;
      }
    }
    if (seenTargets.has(input.targetPath)) {
      throw new Error(`Duplicate target API snapshot: ${input.targetPath}`);
    }
    seenTargets.add(input.targetPath);
    let archived = false;

    try {
      const archive = await readAPITranslationArchive(
        config,
        input.packageKey,
        input.version,
        input.locale,
      );

      if (archive !== undefined) {
        reusableByTarget.set(input.targetPath, reusableAPITranslations(archive, input.translationSource.fields, input.locale));
        validateTranslation(
          {
            version: archive.version,
            sourceHash: archive.sourceHash,
            translations: archive.translations,
          },
          input.translationSource,
          input.locale,
          input.version,
        );
        archived = true;
      }
    } catch {
      archived = false;
    }
    if (archived) {
      continue;
    }
    if (input.fields.length === 0) {
      throw new Error(
        `No API comment fields need translation: ${input.targetPath}`,
      );
    }
    pendingInputs.push(input);
  }

  if (pendingInputs.length === 0) {
    return [];
  }

  if (options.dryRun === true) {
    return pendingInputs.map(input => ({ taskPath: '', targetPath: input.targetPath, packageKey: input.packageKey,
      version: input.version, locale: input.locale, fields: input.fields.length }));
  }
  const apiTranslationDirectory = config.apiTranslationDirectory ??
    path.join(config.repositoryRoot, 'tmp/docs-tools/api-translation');

  await assertNoSymlinkPath(config.repositoryRoot, apiTranslationDirectory);
  await mkdir(apiTranslationDirectory, { recursive: true });
  const runDirectory = await mkdtemp(
    path.join(apiTranslationDirectory, 'run-'),
  );

  try {
    const tasks: ExtractedTranslationTask[] = [];

    for (const [index, input] of pendingInputs.entries()) {
      const task = {
        schemaVersion: 1,
        sourceLocale: input.sourceLocale,
        locale: input.locale,
        packageKey: input.packageKey,
        packageName: input.packageName,
        version: input.version,
        configHash: input.configHash,
        sourceHash: input.sourceHash,
        targetHash: input.targetHash,
        sourcePath: input.sourcePath,
        targetPath: input.targetPath,
        fields: input.fields,
        reusableTranslations: reusableByTarget.get(input.targetPath) ?? {},
      };
      const taskPath = path.join(
        runDirectory,
        `${String(index + 1).padStart(3, '0')}.task.json`,
      );

      await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, {
        flag: 'wx',
      });
      tasks.push({
        taskPath,
        targetPath: input.targetPath,
        packageKey: input.packageKey,
        version: input.version,
        locale: input.locale,
        fields: input.fields.length,
      });
    }

    return tasks;
  } catch (error) {
    await rm(runDirectory, { recursive: true, force: true });
    throw error;
  }
}
