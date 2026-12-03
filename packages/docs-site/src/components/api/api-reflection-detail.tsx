import { DocsLink as Link, useDocsLocation as useLocation } from '../../routing/navigation';
import type { ReactNode } from 'react';
import type { JSONOutput } from 'typedoc';
import {
  childrenOf, formatGenerics, formatSignature, isDeclaration, signaturesOf,
} from '../../data';
import type { TypeToken } from '../../data';
import { apiKindGroup, groupAPIReflections, sortAPIReflections } from './api-reflection-kinds';
import type { APIDescriptionItem } from './api-reflection-content';
import { APIDescriptionList, APIDetailPanel } from './api-reflection-content';
import { APIReflectionLayout, APIReflectionSections } from './api-reflection-layout';
import { partitionInheritedMembers } from './api-reflection-model';

export interface APIReflectionDetailMessages {
  overview: string;
  signature: string;
  description: string;
  parameters: string;
  returns: string;
  extends: string;
  implements: string;
  generics: string;
  deprecated: string;
  defaultValue: string;
  example: string;
}

export interface APIReflectionDetailProps<TReflection extends object> {
  reflection: TReflection;
  showInherited: boolean;
  messages: APIReflectionDetailMessages;
  getGroupLabel: (kind: number) => string;
  renderKind: (kind: number, compact: boolean) => ReactNode;
  renderSource: (reflection: TReflection) => ReactNode;
  renderComment: (
    reflection: TReflection,
    options?: { field?: string; empty?: boolean; inlineCode?: boolean },
  ) => ReactNode;
  renderType: (type: unknown) => ReactNode;
  renderTokens: (tokens: TypeToken[]) => ReactNode;
  getFlagLabel?: (flag: string) => string;
  isExternalInherited: (reflection: TReflection) => boolean;
}

export function APIReflectionDetail<TReflection extends object> ({
  reflection,
  showInherited,
  messages: t,
  getGroupLabel,
  renderKind,
  renderSource,
  renderComment,
  renderType,
  renderTokens,
  isExternalInherited,
  getFlagLabel = flag => flag.replace(/^is/u, '').toLowerCase(),
}: APIReflectionDetailProps<TReflection>) {
  const location = useLocation();
  const value = reflection as unknown as JSONOutput.SomeReflection;
  const allMembers = sortAPIReflections(childrenOf<JSONOutput.SomeReflection>(value));
  const members = allMembers.filter(
    member =>
      showInherited || !isExternalInherited(member as unknown as TReflection),
  );
  const genericParameters =
    'typeParameters' in value
      ? (value.typeParameters as
        | JSONOutput.TypeParameterReflection[]
        | undefined)
      : undefined;
  const signatures = signaturesOf<JSONOutput.SignatureReflection>(reflection);
  const comment = value.comment ?? signatures[0]?.comment;
  const anchorHref = (name: string) =>
    `${location.pathname}${location.search}#${encodeURIComponent(name)}`;

  const inheritedMembers = showInherited
    ? members.filter(
      member =>
        member.flags.isInherited === true &&
        isExternalInherited(member as unknown as TReflection),
    )
    : [];
  const overviewMember = (member: JSONOutput.SomeReflection) => ({
    id: String(member.id),
    name: member.name,
    href: anchorHref(member.name),
    kindLabel: renderKind(member.kind, true),
    optional: member.flags.isOptional === true,
  });
  const toOverviewGroups = (items: typeof members) =>
    groupAPIReflections(items, getGroupLabel).map(([label, groupMembers]) => ({
      id: `api-group-${apiKindGroup(groupMembers[0]?.kind ?? 0)}`,
      label,
      members: groupMembers.map(overviewMember),
    }));
  const extendedTypes = isDeclaration(value) ? value.extendedTypes ?? [] : [];
  const { inheritedByType, inheritedMemberIds } = partitionInheritedMembers(
    inheritedMembers,
    extendedTypes,
  );
  const extendedRelation = extendedTypes.map((type, index) => {
    const typeMembers = inheritedByType[index] ?? [];

    return {
      content: renderType(type),
      inheritedGroups: toOverviewGroups(typeMembers),
    };
  });
  const relations = [
    ...(extendedTypes.length === 0
      ? []
      : [{ id: 'extends', label: t.extends, types: extendedRelation }]),
    ...(isDeclaration(value) && value.implementedTypes !== undefined
      ? [{
        id: 'implements',
        label: t.implements,
        types: value.implementedTypes.map(type => ({
          content: renderType(type),
        })),
      }]
      : []),
  ];

  const annotationLabels = new Map([
    ['@default', t.defaultValue],
    ['@defaultValue', t.defaultValue],
    ['@example', t.example],
  ]);

  function annotationItems(target: TReflection, includeReturns = true): APIDescriptionItem[] {
    const documented = target as unknown as JSONOutput.SomeReflection;

    return (documented.comment?.blockTags ?? []).flatMap((tag, index) =>
      (!includeReturns && tag.tag === '@returns') || !tag.content.some(part => part.text.trim() !== '') ? [] : [{
        key: `annotation-${index}`,
        label: <>{annotationLabels.get(tag.tag) ?? <code>{tag.tag}</code>}{tag.name === undefined ? '' : ` ${tag.name}`}</>,
        content: renderComment(target, {
          field: `${tag.tag}:${tag.name ?? ''}:${index}`,
          inlineCode: tag.tag === '@default' || tag.tag === '@defaultValue',
        }),
      }],
    );
  }

  function documentationItems(target: TReflection, empty = false): APIDescriptionItem[] {
    const documented = target as unknown as JSONOutput.SomeReflection;
    const hasSummary = documented.comment?.summary.some(part => part.text.trim() !== '') === true;

    return empty || hasSummary ? [{
      key: 'description', label: t.description, content: renderComment(target, { empty }),
    }] : [];
  }

  function SignatureDetail ({
    signature,
  }: {
    signature: JSONOutput.SignatureReflection;
  }) {
    const signatureReflection = signature as unknown as TReflection;

    return (
      <APIDetailPanel
        items={[
          {
            key: 'signature',
            variant: 'signature',
            label: t.signature,
            content: (
              <>
                {renderTokens(formatSignature(signature))}
                {renderSource(signatureReflection)}
              </>
            ),
          },
          ...documentationItems(signatureReflection, true),
          ...annotationItems(signatureReflection, false),
          ...(signature.typeParameters ?? []).map(parameter => ({
            key: parameter.id,
            label: t.generics,
            content: <>
              <code>{parameter.name}</code>
              {parameter.type !== undefined && <>{' extends '}{renderType(parameter.type)}</>}
              {parameter.default !== undefined && <>{' = '}{renderType(parameter.default)}</>}
              {renderComment(parameter as unknown as TReflection)}
            </>,
          })),
          ...(signature.parameters ?? []).map(parameter => ({
            key: parameter.id,
            label: t.parameters,
            content: (
              <>
                <code className="api-parameter-name">
                  {parameter.name}
                  {parameter.flags.isOptional === true ? '?' : ''}
                </code>
                {': '}
                {renderType(parameter.type)}
                {renderComment(parameter as unknown as TReflection)}
              </>
            ),
          })),
          {
            key: 'returns',
            label: t.returns,
            content: <>
              {renderType(signature.type)}
              {(signature.comment?.blockTags ?? []).map((tag, index) => tag.tag === '@returns' && (
                <div key={index}>{renderComment(signatureReflection, { field: `${tag.tag}:${tag.name ?? ''}:${index}` })}</div>
              ))}
            </>,
          },
        ]}
      />
    );
  }

  return (
    <APIReflectionLayout>
      <div className="api-title" id={value.name}>
        <Link to={anchorHref(value.name)} className="api-anchor-link">
          #
        </Link>
        {renderKind(value.kind, false)}
        <h1>
          {value.name}
          {genericParameters !== undefined &&
            renderTokens(formatGenerics(genericParameters))}
        </h1>
        {renderSource(reflection)}
        {comment?.blockTags?.some(tag => tag.tag === '@deprecated') ===
          true && <span className="api-tag api-tag--deprecated">{t.deprecated}</span>}
      </div>
      {isDeclaration(value) &&
        (value.extendedTypes !== undefined ||
          value.implementedTypes !== undefined) && (
          <APIDescriptionList
            items={[
              ...(value.extendedTypes === undefined
                ? []
                : [
                  {
                    key: 'extends',
                    label: t.extends,
                    content: value.extendedTypes.map((type, index) => (
                      <span key={index}>{index > 0 && ', '}{renderType(type)}</span>
                    )),
                  },
                ]),
              ...(value.implementedTypes === undefined
                ? []
                : [
                  {
                    key: 'implements',
                    label: t.implements,
                    content: value.implementedTypes.map((type, index) => (
                      <span key={index}>{index > 0 && ', '}{renderType(type)}</span>
                    )),
                  },
                ]),
            ]}
          />
        )}
      {genericParameters !== undefined && genericParameters.length > 0 && (
        <div>
          <h3>{t.generics}</h3>
          {genericParameters.map(parameter => (
            <div key={parameter.id} id={`${value.name}.${parameter.name}`}>
              <strong>{parameter.name}</strong>
              {'type' in parameter && parameter.type !== undefined && (
                <>
                  {' extends '}
                  {renderType(parameter.type)}
                </>
              )}
              {renderComment(parameter as unknown as TReflection)}
            </div>
          ))}
        </div>
      )}
      {signatures.length === 0 && 'type' in value && value.type !== undefined ? (
        <APIDetailPanel items={[
          { key: 'signature', variant: 'signature', label: t.signature, content: renderType(value.type) },
          ...documentationItems(reflection),
          ...annotationItems(reflection),
        ]} />
      ) : (
        <>
          {renderComment(reflection, { empty: signatures.length === 0 })}
          <APIDetailPanel items={annotationItems(reflection)} />
          {signatures.map(signature => <SignatureDetail key={signature.id} signature={signature} />)}
        </>
      )}
      <APIReflectionSections
        overviewLabel={t.overview}
        reflectionLabel={
          <>
            {renderKind(value.kind, true)} {value.name}
          </>
        }
        relations={relations}
        overviewGroups={toOverviewGroups(
          members.filter(member => !inheritedMemberIds.has(member.id)),
        )}
        groups={groupAPIReflections(members, getGroupLabel).map(([label, groupMembers]) => ({
          id: `api-group-${apiKindGroup(groupMembers[0]?.kind ?? 0)}`,
          label,
          members: groupMembers.map(member => {
            const memberReflection = member as unknown as TReflection;
            const memberSignatures =
              signaturesOf<JSONOutput.SignatureReflection>(member);

            return {
              ...overviewMember(member),
              headerContent: (
                <>
                  {renderSource(memberReflection)}
                  {[member.comment, ...memberSignatures.map(signature => signature.comment)]
                    .some(comment => comment?.blockTags?.some(tag => tag.tag === '@deprecated') === true) && (
                    <span className="api-tag api-tag--deprecated">{t.deprecated}</span>
                  )}
                  {Object.entries(member.flags)
                    .filter(([flag, enabled]) => enabled === true && flag !== 'isOptional')
                    .map(([flag]) => (
                      <span key={flag} className="api-tag">
                        {getFlagLabel(flag)}
                      </span>
                    ))}
                </>
              ),
              children: (
                <>
                  {memberSignatures.length > 0 ? (
                    <>
                      {renderComment(memberReflection)}
                      <APIDetailPanel items={annotationItems(memberReflection)} />
                      {memberSignatures.map(signature => <SignatureDetail key={signature.id} signature={signature} />)}
                    </>
                  ) : (
                    <APIDetailPanel items={[
                      { key: 'signature', variant: 'signature', label: t.signature,
                        content: renderType('type' in member ? member.type : undefined) },
                      ...documentationItems(memberReflection),
                      ...annotationItems(memberReflection),
                    ]} />
                  )}
                </>
              ),
            };
          }),
        }))}
      />
    </APIReflectionLayout>
  );
}
