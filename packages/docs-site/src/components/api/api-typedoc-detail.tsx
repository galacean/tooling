import { getCommonMessages } from '../../i18n/messages';
import { useDocsI18n } from '../../providers/i18n';
import type { CommonSiteMessageKey } from '../../i18n/messages';
import type { JSONOutput } from 'typedoc';
import type { Key, ReactNode } from 'react';
import {
  childrenOf, formatSignature, formatType, getAPICommentContent, isExternalInherited, resolveAPICommentLink, resolveAPIMarkdownLink, signaturesOf,
} from '../../data';
import type { APICommentContext, TypeToken } from '../../data';
import { APIComment, APISourceLinks } from './api-reflection-content';
import type { APICommentProps } from './api-reflection-content';
import { APIReflectionDetail } from './api-reflection-detail';
import type { APIReflectionDetailMessages } from './api-reflection-detail';
import { APIKindLabel } from './api-kind-label';
import { APITokens } from './api-tokens';
import { APITypeReference } from './api-type-reference';

export interface APITypeDocContext<
  TProject extends object,
  TReflection extends object,
  TLocale extends string,
> extends APICommentContext<TProject, TReflection> {
  locale: TLocale;
}

export type APITypeDocDetailMessages = APIReflectionDetailMessages &
  APICommentProps['messages'] & {
  definition: string;
  sourceType: string;
  source: string;
  members: string;
}

export interface APITypeDocDetailProps<
  TProject extends object,
  TReflection extends object,
  TLocale extends string,
> {
  reflection: TReflection;
  context: APITypeDocContext<TProject, TReflection, TLocale>;
  showInherited: boolean;
  messages: APITypeDocDetailMessages;
  getGroupLabel: (kind: number) => string;
  getRepositoryFileURL: ((revision: string, filePath?: string) => string) | undefined;
}

export function APITypeDocDetail<
  TProject extends object,
  TReflection extends object,
  TLocale extends string,
> ({
  reflection,
  context,
  showInherited,
  messages: t,
  getGroupLabel,
  getRepositoryFileURL,
}: APITypeDocDetailProps<TProject, TReflection, TLocale>) {
  const i18n = useDocsI18n();
  const reflectionRecord = reflection as unknown as Record<string, unknown>;
  const reflectionFlags = reflectionRecord['flags'];

  if (
    reflectionFlags !== null &&
    typeof reflectionFlags === 'object' &&
    'isExternal' in reflectionFlags &&
    reflectionFlags.isExternal === true &&
    typeof reflectionRecord['externalUrl'] === 'string'
  ) {
    return (
      <APITypeReference
        text={String(reflectionRecord['name'])}
        externalURL={reflectionRecord['externalUrl']}
      />
    );
  }
  const renderKind = (kind: number, compact: boolean) => (
    <APIKindLabel kind={kind} label={getGroupLabel(kind)} compact={compact} />
  );

  function renderSource (sourceReflection: TReflection): ReactNode {
    const sourceValue =
      sourceReflection as unknown as JSONOutput.SomeReflection;
    const sources = 'sources' in sourceValue ? (sourceValue.sources ?? []) : [];

    return <APISourceLinks sources={sources} label={t.source} />;
  }

  function renderComment (
    target: TReflection,
    options?: { field?: string; empty?: boolean; inlineCode?: boolean },
  ): ReactNode {
    const targetValue = target as unknown as JSONOutput.SomeReflection;
    const field = options?.field ?? 'summary';
    const content = getAPICommentContent<
      JSONOutput.CommentDisplayPart
    >(targetValue, field);
    const text = content?.parts
      .map(part => {
        const url = resolveAPICommentLink(part, context, getRepositoryFileURL);

        return url === undefined ? part.text : `[${part.text}](${url})`;
      })
      .join('');

    return (
      <APIComment
        text={text}
        locale={context.locale}
        messages={t}
        empty={options?.empty ?? false}
        inlineCode={options?.inlineCode ?? false}
        resolveLink={url =>
          resolveAPIMarkdownLink(url, target, context, getRepositoryFileURL)
        }
      />
    );
  }

  function renderTypeReference (
    reference: JSONOutput.ReferenceType,
    text: string,
    key: Key,
  ): ReactNode {
    if (reference.externalUrl !== undefined) {
      return (
        <APITypeReference
          key={key}
          text={text}
          externalURL={reference.externalUrl}
        />
      );
    }
    const target = context.index.resolve(reference.target);
    const targetValue = target as unknown as
      | JSONOutput.SomeReflection
      | undefined;
    const url =
      targetValue === undefined
        ? undefined
        : context.reflectionHref(targetValue.id);

    if (targetValue === undefined || url === undefined) {
      return (
        <APITypeReference
          key={key}
          text={text}
          {...(reference.externalUrl === undefined
            ? {}
            : { externalURL: reference.externalUrl })}
          unresolvedTitle={`${t.sourceType}: ${reference.package ?? ''} ${reference.qualifiedName ?? reference.name
            }`}
        />
      );
    }
    const signatures =
      signaturesOf<JSONOutput.SignatureReflection>(targetValue);
    const summary =
      getAPICommentContent<JSONOutput.CommentDisplayPart>(
        targetValue,
        'summary',
      ) ??
      (signatures[0] === undefined
        ? undefined
        : getAPICommentContent<JSONOutput.CommentDisplayPart>(
          signatures[0],
          'summary',
        ));

    return (
      <APITypeReference
        key={key}
        text={text}
        {...(reference.externalUrl === undefined
          ? {}
          : { externalURL: reference.externalUrl })}
        generic={reference.refersToTypeParameter === true}
        target={{
          name: targetValue.name,
          href: url,
          definitionLabel: t.definition,
          signatures: signatures.map(signature => formatSignature(signature)),
          ...('type' in targetValue && targetValue.type !== undefined
            ? { type: formatType(targetValue.type) }
            : {}),
          summary: summary?.parts.map(part => part.text).join('') ?? '',
          noDescription: t.noDescription,
          membersLabel: t.members,
          members: childrenOf(targetValue).map(child => ({
            name: child.name,
            href:
              context.reflectionHref(child.id) ??
              url,
            kindLabel: renderKind(child.kind, true),
          })),
        }}
      />
    );
  }

  function renderTokens (tokens: TypeToken[]): ReactNode {
    return (
      <APITokens
        tokens={tokens}
        renderReference={(reference, text, key) =>
          renderTypeReference(reference as JSONOutput.ReferenceType, text, key)
        }
      />
    );
  }

  function renderType (type: unknown): ReactNode {
    return renderTokens(formatType(type));
  }

  return (
    <APIReflectionDetail<TReflection>
      reflection={reflection}
      showInherited={showInherited}
      messages={{
        overview: t.overview,
        signature: t.signature,
        description: t.description,
        parameters: t.parameters,
        returns: t.returns,
        extends: t.extends,
        implements: t.implements,
        generics: t.generics,
        deprecated: '@deprecated',
        defaultValue: t.defaultValue,
        example: t.example,
      }}
      getGroupLabel={getGroupLabel}
      renderKind={renderKind}
      renderSource={renderSource}
      renderComment={renderComment}
      renderType={renderType}
      renderTokens={renderTokens}
      getFlagLabel={flag => {
        const key = flag.replace(/^is/u, '').toLowerCase();
        const labels = getCommonMessages(context.locale, i18n);

        return key in labels ? labels[key as CommonSiteMessageKey] : key;
      }}
      isExternalInherited={member =>
        isExternalInherited(member, context.index)
      }
    />
  );
}
