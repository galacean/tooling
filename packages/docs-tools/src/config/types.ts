import type { DocsRoutePaths, DocsDataBaseURLs, DocsI18nOptions, DocsSitePageDeclaration } from '@galacean/docs-site';
import type { APIVersionManifest } from '../api/versions';
import type { SearchCategoryDeclaration } from '@galacean/docs-site';

export interface SearchBuildConfig {
  categories?: SearchCategoryDeclaration<string, string>[];
  /** JSON arrays of SearchRecord, with one record per destination locale. */
  sources?: string[];
}

export type SitePageConfig = DocsSitePageDeclaration<string, string>;

/** Serializable project declaration; filesystem paths are relative to the repository or package. */
export interface DocsProjectConfigInput {
  search?: SearchBuildConfig;
  i18n?: DocsI18nOptions;
  routePaths?: DocsRoutePaths;
  sourceLocale: string;
  defaultLocale?: string;
  locales: string[];
  siteName?: string;
  pages?: SitePageConfig[];
  api?: {
    dataDirectory: string;
    repository?: string;
    versions?: string[];
    generation?: { scope?: 'latest' };
    packages?: APIPackageConfig[];
    typedocOptions?: Record<string, unknown>;
    sourceLinkTemplate?: string;
  };
  manual?: { dataDirectory: string; collections?: ManualCollectionConfig[] };
  translationDirectory?: string;
  distDirectory?: string;
  dataBaseUrls?: DocsDataBaseURLs;
}

export interface APIReadmeConfig {
  sourceLocale?: string;
  files: Record<string, string>;
}

export interface APIPackageConfig {
  key: string;
  name: string;
  directory: string;
  tsconfig: string;
  entries: APIEntryConfig[];
  readme?: APIReadmeConfig;
  /** Overrides the default API repository and release series for this package. */
  source?: APIPackageSource;
}

export interface APIPackageSource extends APIVersionManifest {
  sourceLocale?: string;
  sourceLinkTemplate?: string;
}

export interface ManualCollectionConfig {
  key: string;
  /** Localized sidebar section heading; source document groups remain unchanged. */
  section?: Record<string, string>;
  routePrefix?: string;
  source:
    | { type: 'local'; directory: string; locale: string }
    | {
        type: 'yuque';
        mode: 'repo';
        baseURL: string;
        namespace: string;
        tokenEnv: string;
        locale: string;
      }
    | {
        type: 'yuque';
        mode: 'documents';
        baseURL: string;
        tokenEnv: string;
        locale: string;
        documents: ManualDocumentConfig[];
      };
  ignore?: {
    docIds?: string[];
    slugs?: string[];
    documentRefs?: { namespace: string; slug: string }[];
    titleContains?: string[];
  };
}

export interface ResolvedDocsBuildConfig {
  search?: SearchBuildConfig;
  repositoryRoot: string;
  configPath: string;
  i18n?: DocsI18nOptions;
  routePaths?: DocsRoutePaths;
  sourceLocale: string;
  defaultLocale?: string;
  locales: string[];
  apiDirectory: string;
  apiVersions?: APIVersionManifest;
  apiConfigured?: boolean;
  manualDirectory: string;
  manualConfigured?: boolean;
  translationDirectory?: string;
  distDirectory?: string;
  apiTranslationDirectory?: string;
  translationCacheDirectory?: string;
  dataBaseURLs?: DocsDataBaseURLs;
  siteName?: string;
  pages?: SitePageConfig[];
  apiPackages?: APIPackageConfig[];
  /** All configured package keys when operating on one source within a shared manifest. */
  apiManifestPackageKeys?: string[];
  manuals?: ManualCollectionConfig[];
  typedocOptions?: Record<string, unknown>;
  sourceLinkTemplate?: string;
}

export interface APIEntryConfig {
  key: string;
  source: string;
  types: string;
}

export interface ManualDocumentConfig {
  namespace: string;
  slug: string;
  routeSlug: string;
  group?: string;
  docId?: string;
}
