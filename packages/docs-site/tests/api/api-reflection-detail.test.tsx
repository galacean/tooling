import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from '../router';
import { describe, expect, it } from 'vitest';
import { APIReflectionDetail } from '../../src/components/api/api-reflection-detail';
import type { APIReflectionDetailMessages } from '../../src/components/api/api-reflection-detail';

const messages: APIReflectionDetailMessages = {
  overview: 'Overview',
  signature: 'Signature',
  description: 'Description',
  parameters: 'Parameters',
  returns: 'Returns',
  extends: 'Extends',
  implements: 'Implements',
  generics: 'Generics',
  deprecated: 'Deprecated',
  defaultValue: 'Default value',
  example: 'Example',
};

const reflection = {
  id: 1,
  name: 'Widget',
  kind: 256,
  variant: 'declaration',
  flags: {},
  comment: { summary: [{ kind: 'text', text: 'Widget summary' }] },
  typeParameters: [
    {
      id: 2,
      name: 'T',
      kind: 131072,
      variant: 'typeParam',
      flags: {},
      type: { type: 'intrinsic', name: 'string' },
    },
  ],
  children: [
    {
      id: 3,
      name: 'value',
      kind: 1024,
      variant: 'declaration',
      flags: { isOptional: true },
      type: { type: 'intrinsic', name: 'string' },
    },
    {
      id: 4,
      name: 'run',
      kind: 2048,
      variant: 'declaration',
      flags: {},
      signatures: [
        {
          id: 5,
          name: 'run',
          kind: 4096,
          variant: 'signature',
          flags: {},
          parameters: [
            {
              id: 6,
              name: 'input',
              kind: 32768,
              variant: 'param',
              flags: {},
              type: { type: 'intrinsic', name: 'string' },
            },
          ],
          type: { type: 'intrinsic', name: 'boolean' },
        },
      ],
    },
  ],
};

describe('APIReflectionDetail', () => {
  it('groups inherited members under their parent type and keeps unmatched members at the root', () => {
    const inheritedReflection = {
      ...reflection,
      extendedTypes: [
        { type: 'reference', target: -1, name: 'BaseOne' },
        { type: 'reference', target: -1, name: 'BaseTwo' },
        { type: 'reference', target: -1, name: 'pkgOne.Base' },
        { type: 'reference', target: -1, name: 'pkgTwo.Base' },
        { type: 'reference', target: -1, name: 'Base' },
        { type: 'reference', target: -1, name: 'Base' },
      ],
      children: [
        {
          id: 10,
          name: 'firstInherited',
          kind: 1024,
          variant: 'declaration',
          flags: { isInherited: true },
          inheritedFrom: {
            type: 'reference',
            target: -1,
            name: 'pkg.BaseOne.firstInherited',
          },
        },
        {
          id: 11,
          name: 'secondInherited',
          kind: 1024,
          variant: 'declaration',
          flags: { isInherited: true },
          inheritedFrom: {
            type: 'reference',
            target: -1,
            name: 'pkg.BaseTwo.secondInherited',
          },
        },
        {
          id: 12,
          name: 'unmatchedInherited',
          kind: 1024,
          variant: 'declaration',
          flags: { isInherited: true },
          inheritedFrom: {
            type: 'reference',
            target: -1,
            name: 'pkg.OtherBase.unmatchedInherited',
          },
        },
        {
          id: 13,
          name: 'ambiguousInherited',
          kind: 1024,
          variant: 'declaration',
          flags: { isInherited: true },
          inheritedFrom: {
            type: 'reference',
            target: -1,
            name: 'Base.ambiguousInherited',
          },
        },
      ],
    };
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <APIReflectionDetail
          reflection={inheritedReflection}
          showInherited
          messages={messages}
          getGroupLabel={() => 'Properties'}
          renderKind={(_kind, compact) => <span>{compact ? 'P' : 'Property'}</span>}
          renderSource={() => null}
          renderComment={() => null}
          renderType={type => <code>{JSON.stringify(type)}</code>}
          renderTokens={tokens => <code>{tokens.map(token => token.text).join('')}</code>}
          isExternalInherited={member =>
            (member as { flags?: { isInherited?: boolean } }).flags?.isInherited === true
          }
        />
      </MemoryRouter>,
    );

    const overview = markup.split('class="api-overview-tree">')[1] ?? '';
    const parentBranches =
      overview.split('<strong class="api-overview-root">')[0] ?? '';
    const rootBranches =
      overview.split('<strong class="api-overview-root">')[1] ?? '';
    const firstParent = parentBranches.indexOf('BaseOne');
    const firstMember = parentBranches.indexOf('firstInherited');
    const secondParent = parentBranches.indexOf('BaseTwo');
    const secondMember = parentBranches.indexOf('secondInherited');

    expect(firstParent).toBeGreaterThanOrEqual(0);
    expect(firstMember).toBeGreaterThan(firstParent);
    expect(secondParent).toBeGreaterThan(firstMember);
    expect(secondMember).toBeGreaterThan(secondParent);
    expect(rootBranches).toContain('unmatchedInherited');
    expect(rootBranches).toContain('ambiguousInherited');
    expect(parentBranches).not.toContain('ambiguousInherited');
  });

  it('renders generic declarations, signatures, grouped members, and consumer-provided content', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <APIReflectionDetail
          reflection={reflection}
          showInherited={false}
          messages={messages}
          getGroupLabel={kind => (kind === 1024 ? 'Properties' : 'Methods')}
          renderKind={(kind, compact) => (
            <span>{compact ? `K${kind}` : `Kind ${kind}`}</span>
          )}
          renderSource={() => <small>Source</small>}
          renderComment={(target, options) => {
            const comment = target.comment;
            const summary = comment?.summary?.map(part => part.text).join('');

            return <p>{options?.field ?? summary ?? 'Summary'}</p>;
          }}
          renderType={type => <code>{JSON.stringify(type)}</code>}
          renderTokens={tokens => (
            <code>{tokens.map(token => token.text).join('')}</code>
          )}
          isExternalInherited={() => false}
        />
      </MemoryRouter>,
    );

    expect(markup).toContain(
      '<h1>Widget<code>&lt;T extends string&gt;</code></h1>',
    );
    expect(markup).toContain('Widget summary');
    expect(markup).toContain('Properties');
    expect(markup).toContain('<h3>value?</h3>');
    expect(markup).toContain('Methods');
    expect(markup).toContain('run(input: string): boolean');
    expect(markup).toContain('Source');
    expect(markup).toContain('href="/#value"');
  });
});

it('keeps member annotations, deprecation and generic parameter documentation', () => {
  const value = {
    id: 1, name: 'Widget', kind: 128, variant: 'declaration', flags: {}, children: [
      { id: 2, name: 'value', kind: 1024, variant: 'declaration', flags: {},
        type: { type: 'intrinsic', name: 'string' },
        comment: { summary: [], blockTags: [{ tag: '@deprecated', content: [{ kind: 'text', text: 'Use nextValue.' }] }] } },
      { id: 3, name: 'run', kind: 2048, variant: 'declaration', flags: {}, signatures: [
        { id: 4, name: 'run', kind: 4096, variant: 'signature', flags: {}, type: { type: 'intrinsic', name: 'void' },
          typeParameters: [{ id: 5, name: 'T', kind: 131072, variant: 'typeParam', flags: {},
            type: { type: 'intrinsic', name: 'string' }, default: { type: 'intrinsic', name: 'string' },
            comment: { summary: [{ kind: 'text', text: 'Input type.' }] } }] },
      ] },
    ],
  };
  const markup = renderToStaticMarkup(<MemoryRouter>
    <APIReflectionDetail
      reflection={value} showInherited={false} messages={messages}
      getGroupLabel={kind => String(kind)} renderKind={() => null} renderSource={() => null}
      renderType={type => <code>{JSON.stringify(type)}</code>}
      renderTokens={tokens => <code>{tokens.map(token => token.text).join('')}</code>}
      renderComment={(target, options) => {
        const record = target as { comment?: { summary: { text: string }[]; blockTags?: { content: { text: string }[] }[] } };
        const parts = options?.field?.startsWith('@deprecated') ? record.comment?.blockTags?.[0]?.content : record.comment?.summary;

        return <p>{parts?.map(part => part.text).join('')}</p>;
      }}
      isExternalInherited={() => false}
    />
  </MemoryRouter>);

  expect(markup).toContain('<dt><code>@deprecated</code></dt><dd>');
  expect(markup).toContain('Use nextValue.');
  expect(markup).toContain('api-tag--deprecated');
  expect(markup).toContain('Input type.');
  expect(markup).toContain('Generics');
});
