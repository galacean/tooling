import type { DocsSiteAPIOptions } from '../config/types';
import type { APIManifest, APIRepositorySource } from './api-manifest';
import { resolveAPIReadmeImage, resolveAPIReadmeLink } from './api-readme';

/** Resolve repository links from the manifest source and explicit site options. */
export function apiRepositoryOptions(source: APIRepositorySource, options?: Partial<DocsSiteAPIOptions>): Partial<DocsSiteAPIOptions> {
  const url = new URL(source.repository);
  const repositoryPath = url.pathname.replace(/\/$/u, '').replace(/\.git$/u, '');
  const github = url.origin === 'https://github.com';
  const template = source.sourceLinkTemplate ?? (github ? `${url.origin}${repositoryPath}/blob/{commit}/{path}#L{line}` : undefined);
  const rawTemplate = template !== undefined && template === options?.sourceLinkTemplate && options.rawAssetURLTemplate !== undefined
    ? options.rawAssetURLTemplate
    : github ? `https://raw.githubusercontent.com${repositoryPath}/main/{path}{search}` : undefined;

  return {
    ...(options?.packageReadmes === undefined ? {} : { packageReadmes: options.packageReadmes }),
    ...(template === undefined ? {} : { sourceLinkTemplate: template }),
    ...(rawTemplate === undefined ? {} : { rawAssetURLTemplate: rawTemplate }),
  };
}

export function repositoryFileURL(template: string | undefined): ((revision: string, path?: string) => string) | undefined {
  return template === undefined ? undefined : (revision, path = '') => template.replace(/#L\{line\}$/u, '')
    .replaceAll('{commit}', revision).replaceAll('{path}', path.replace(/^\//u, ''));
}

export function createPackageReadmeResolvers(
  packageKey: string,
  source: APIRepositorySource,
  { packages, repository, locales, getPackageHref }: {
    packages: APIManifest['packages'];
    repository: Partial<DocsSiteAPIOptions> | undefined;
    locales: readonly string[];
    getPackageHref: (locale: string, key: string) => string;
  },
) {
  const options = apiRepositoryOptions(source, repository);
  const getFileURL = repositoryFileURL(options.sourceLinkTemplate);
  const rawTemplate = options.rawAssetURLTemplate;
  const packageReadmes = Object.fromEntries(packages
    .filter(pkg => pkg.current.source.repository === source.repository)
    .map(pkg => [pkg.key, options.packageReadmes?.[pkg.key] ?? {}]));
  const files = packageReadmes[packageKey];
  const fallbackPath = locales.map(locale => files?.[locale]).find(file => file !== undefined);
  const readmePath = (locale: string) => files?.[locale] ?? fallbackPath;

  return {
    resolveLink: (url: string, locale: string) => resolveAPIReadmeLink(packageKey, url, {
      locales,
      packageReadmes,
      getPackageHref,
      getRepositoryURL: (path, search, hash) => getFileURL?.('main', path + search + hash) ?? url,
    }, readmePath(locale)),
    resolveImage: (url: string, locale: string) => {
      if (rawTemplate === undefined) {
        return url;
      }

      return resolveAPIReadmeImage(
        packageKey,
        url,
        (path, search) => rawTemplate.replace('{path}', path.replace(/^\//u, '')).replace('{search}', search),
        readmePath(locale),
      );
    },
  };
}
