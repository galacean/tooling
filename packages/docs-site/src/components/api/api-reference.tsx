import type { ReactNode } from 'react';
import type { CommonSiteMessages } from '../../i18n/messages';
import type { DocsNavigation } from '../../routing/navigation';
import type { APITarget } from '../../routing/targets';
import type { APISource } from '../../data/api-source';
import { apiRepositoryOptions, createPackageReadmeResolvers, repositoryFileURL } from '../../data/api-repository';
import { usePageEnvironment } from '../../providers/page';
import { APIReferencePage } from './api-reference-page';
import type { APISelection } from '../../data/api-selection';
import { APITypeDocDetail } from './api-typedoc-detail';
import type { APITypeDocContext } from './api-typedoc-detail';
import { APIKindLabel } from './api-kind-label';
import { apiKindGroup } from './api-reflection-kinds';
import { APIPackageReadme } from './api-package-readme';

export interface APIProps {
  source: APISource;
  href: (target: APITarget) => string;
  selection?: APISelection | undefined;
  locale?: string;
  messages?: Partial<CommonSiteMessages>;
  navigation?: DocsNavigation;
  onPackageChange?: (key: string) => void;
  onVersionChange?: (version: string) => void;
}

export function API({
  source,
  href,
  selection,
  locale: language,
  messages,
  navigation,
  onPackageChange,
  onVersionChange,
}: APIProps) {
  const { locale, messages: t, shell } = usePageEnvironment(language, messages);
  const { repository } = source;
  const getPackageHref = (locale: string, packageKey: string) => href({ kind: 'package', locale, packageKey });
  const groupLabel = (kind: number) => t[apiKindGroup(kind)];
  const renderKind = (kind: number, compact: boolean): ReactNode => (
    <APIKindLabel kind={kind} label={groupLabel(kind)} compact={compact} />
  );

  return (
    <APIReferencePage
      locale={locale}
      selection={selection}
      navigation={navigation}
      onPackageChange={onPackageChange}
      onVersionChange={onVersionChange}
      onTitleChange={shell?.setTitle}
      onContentLocalesChange={shell?.setContentLocales}
      onSidebarCollapsed={shell?.setSidebarCollapsed}
      messages={t}
      loadManifest={source.loadManifest}
      loadAPI={source.loadAPI}
      getAPIHref={locale => href({ kind: 'api', locale })}
      getPackageHref={getPackageHref}
      getSymbolHref={(locale, packageKey, version, symbol, entryKey) =>
        href({ kind: 'symbol', locale, packageKey, version, symbol, entryKey })
      }
      getGroupLabel={groupLabel}
      renderKind={renderKind}
      renderPackageReadme={(packageKey, pageLocale, version, manifest) => (
        <APIPackageReadme
          messages={t}
          packageKey={packageKey}
          locale={pageLocale}
          loadReadme={source.loadReadme}
          {...createPackageReadmeResolvers(packageKey, version.source, {
            packages: manifest.packages,
            repository,
            locales: source.locales,
            getPackageHref,
          })}
        />
      )}
      renderReflection={(reflection, data, version, versionInfo, showInherited) => {
        const context: APITypeDocContext<object, object, string> = {
          project: data.project,
          index: data.index,
          reflectionHref: (id, anchor) => {
            const target = data.index.target(locale, version, id);

            return target && href(anchor !== undefined ? { ...target, anchor } : target);
          },
          locale,
          version,
          commit: versionInfo.commit,
        };

        return (
          <APITypeDocDetail
            reflection={reflection}
            context={context}
            showInherited={showInherited}
            messages={{ ...t, deprecated: '@deprecated' }}
            getGroupLabel={groupLabel}
            getRepositoryFileURL={repositoryFileURL(apiRepositoryOptions(versionInfo.source, repository).sourceLinkTemplate)}
          />
        );
      }}
    />
  );
}
