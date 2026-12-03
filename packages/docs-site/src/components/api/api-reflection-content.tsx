import { useDocsI18n } from '../../providers/i18n';
import { getLocaleDefinition } from '../../i18n/registry';
import type { ReactNode } from 'react';
import { Icon, MarkdownContent } from '../shared';
import type { MarkdownMessages } from '../shared/markdown';

export interface APICommentProps {
  text: string | undefined;
  locale: string;
  messages: Partial<MarkdownMessages> & {
    noDescription: string;
    copy: string;
    copied: string;
    copyFailed: string;
  };
  resolveLink?: (url: string) => string;
  empty?: boolean;
  inlineCode?: boolean;
}

export function APIComment({
  text,
  locale,
  messages: t,
  resolveLink,
  empty = false,
  inlineCode = false,
}: APICommentProps) {
  const i18n = useDocsI18n();

  if (text === undefined) {
    return empty ? (
      <p className="api-no-description">{t.noDescription}</p>
    ) : null;
  }

  const code = inlineCode ? /^```[^\n]*\n([^\n]*)\n```\s*$/u.exec(text)?.[1] : undefined;

  return (
    <div className="api-comment" lang={locale} dir={getLocaleDefinition(locale, i18n.localeDefinitions).direction}>
      {code !== undefined && code.length <= 120 ? <code className="api-default-value">{code}</code> : (
        <MarkdownContent
          messages={t}
          text={text}
          {...(resolveLink === undefined ? {} : { resolveLink })}
        />
      )}
    </div>
  );
}

export interface APIDescriptionItem {
  key: string | number;
  label: ReactNode;
  content: ReactNode;
  variant?: 'signature';
}

export function APIDescriptionList({ items }: { items: APIDescriptionItem[] }) {
  return (
    <dl className="api-descriptions">
      {items.map(item => (
        <div className={`api-description-row${item.variant === 'signature' ? ' api-description-row--signature' : ''}`} key={item.key}>
          <dt>{item.label}</dt>
          <dd>{item.content}</dd>
        </div>
      ))}
    </dl>
  );
}

export function APIDetailPanel({ items }: { items: APIDescriptionItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="api-detail-panel">
      <APIDescriptionList items={items} />
    </div>
  );
}

export interface APISourceReference {
  fileName: string;
  line: number;
  url?: string;
}

export function APISourceLinks({
  sources,
  label,
}: {
  sources: APISourceReference[];
  label: string;
}) {
  return (
    <>
      {sources
        .filter(source => source.url !== undefined)
        .map(source => (
          <a
            key={source.url}
            href={source.url}
            className="api-source docs-icon-action"
            target="_blank"
            rel="noreferrer"
            title={`${label}: ${source.fileName}:${source.line}`}
          >
            <Icon name="source" />
          </a>
        ))}
    </>
  );
}
