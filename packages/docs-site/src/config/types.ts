import type { DocsRoutePaths, DocsRoutes } from '../routing/paths';
import type { CSSProperties, ReactNode } from 'react';
import type { CommonSiteMessages, DocsI18nOptions } from '../i18n/messages';
import type { DocsSiteStorageKeyOverrides, DocsSiteStorageKeys } from '../preferences/storage';
import type { IconName } from '../components/shared/icon';
import type { SearchCategoryDeclaration } from '../search/categories';

export type DocsSiteMessages = CommonSiteMessages & { manualIntro: string };

/** Public theme and layout tokens scoped to the site's DocsRoot. */
export type DocsSiteStyle = CSSProperties & {
  [key: `--site-${string}`]: string | number | undefined;
};

export interface DocsSiteAppearance {
  /** Use mark when the image already includes the product name. */
  brandMode?: 'mark-and-label' | 'mark';
  style?: DocsSiteStyle;
}

export interface DocsDataBaseURLs {
  production?: string;
  development?: string;
}

export interface DocsSiteAPIOptions<TLocale extends string = string> {
  sourceLinkTemplate: string;
  rawAssetURLTemplate: string;
  packageReadmes: Readonly<Record<string, Partial<Record<TLocale, string>>>>;
}

export type DocsSitePageDeclaration<TLocale extends string = string, TIcon extends string = IconName> =
  ({ slug: null } | { slug: string; title: Readonly<Record<TLocale, string>> }) & {
    icon?: TIcon;
    trailingIcon?: TIcon;
    external?: string;
    seo?: { description?: Readonly<Partial<Record<TLocale, string>>> };
  };

export type DocsSitePage<TLocale extends string> = DocsSitePageDeclaration<TLocale> & {
  render: (locale: TLocale) => ReactNode;
  /** Use the compact documentation header and section switcher for a custom page. */
  layout?: 'site' | 'document';
  /** Disable the default site footer when the page supplies its own. */
  footer?: boolean;
};

export interface DocsSiteOptions<TLocale extends string> {
  routePaths?: DocsRoutePaths;
  /** URL path where the router is mounted, for example /docs/. */
  baseURL: string;
  /** Published prefix before data/, independent of the router base. */
  dataBaseURL?: string;
  locales: readonly TLocale[];
  defaultLocale: TLocale;
  brandLabel: string;
  brandMarkURLs: Readonly<{ light: string; dark: string }>;
  appearance?: DocsSiteAppearance;
  docsBrandMarkURLs?: Readonly<{ light: string; dark: string }>;
  githubHref?: string;
  storageKeys?: DocsSiteStorageKeyOverrides;
  i18n?: DocsI18nOptions;
  localeLabels?: Readonly<Partial<Record<TLocale, string>>>;
  messages: (locale: TLocale) => DocsSiteMessages;
  /** Explicitly enable manuals, optionally overriding their published directory. */
  manual: boolean | { dataURL?: string };
  api?: DocsSiteAPIOptions<TLocale>;
  siteOrigin?: string;
  getSearchDataURL?: (locale: TLocale) => string;
  search?: { categories?: readonly SearchCategoryDeclaration<TLocale>[] };
}

export type ResolvedDocsSiteOptions<TLocale extends string> = Omit<
  DocsSiteOptions<TLocale>,
  'dataBaseURL' | 'docsBrandMarkURLs' | 'storageKeys' |
  'manual' | 'siteOrigin' | 'getSearchDataURL' | 'localeLabels' | 'routePaths'
> & {
  routes: DocsRoutes;
  localeLabels: Readonly<Record<TLocale, string>>;
  dataBaseURL: string;
  docsBrandMarkURLs: Readonly<{ light: string; dark: string }>;
  storageKeys: DocsSiteStorageKeys;
  manual: false | { dataURL: string };
  siteOrigin: string;
  getSearchDataURL: (locale: TLocale) => string;
};
