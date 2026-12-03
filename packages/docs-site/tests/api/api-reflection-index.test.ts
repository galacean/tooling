import { describe, expect, it } from 'vitest';
import { buildReflectionIndex, isExternalInherited } from '@galacean/docs-site';

describe('shared API reflection index', () => {
  it('indexes nested members, resolves aliases and symbols, and delegates route construction', () => {
    const project = {
      id: 1,
      name: 'Project',
      variant: 'project',
      symbolIdMap: {
        20: {
          packageName: '@scope/pkg',
          packagePath: 'src/index.ts',
          qualifiedName: 'Root',
        },
      },
      children: [
        {
          id: 10,
          name: '@scope/pkg',
          variant: 'declaration',
          children: [
            {
              id: 20,
              name: 'Root',
              variant: 'declaration',
              children: [{ id: 21, name: 'member', variant: 'declaration' }],
            },
            { id: 30, name: 'Alias', variant: 'reference', target: 20 },
          ],
        },
      ],
    };
    const packages = [
      {
        key: 'pkg',
        name: '@scope/pkg',
        version: '1.2.3',
        entries: [
          { key: 'root', symbols: [{ name: 'Root', id: 20, kind: 256 }] },
        ],
      },
    ];
    const index = buildReflectionIndex(
      project,
      packages,
    );

    expect(index.resolve(30)).toMatchObject({ id: 20, name: 'Root' });
    expect(
      index.resolve({
        packageName: '@scope/pkg',
        packagePath: 'src/index.ts',
        qualifiedName: 'Root',
      }),
    ).toMatchObject({ id: 20 });
    expect(index.parents.get(21)).toBe(20);
    expect(index.target('en', 'current', 21)).toEqual({kind: 'symbol', locale: 'en', version: '1.2.3', packageKey: 'pkg', entryKey: 'root', symbol: 'Root', anchor: 'member'});
  });

  it('identifies inherited members whose targets are external to the snapshot', () => {
    const project = {
      id: 1,
      name: 'Project',
      variant: 'project',
      children: [
        {
          id: 20,
          name: 'Root',
          variant: 'declaration',
          children: [
            {
              id: 21,
              name: 'external',
              variant: 'declaration',
              inheritedFrom: { target: -1 },
            },
          ],
        },
      ],
    };
    const index = buildReflectionIndex(project, []);
    const member = index.byId.get(21);

    expect(member).toBeDefined();
    if (member !== undefined) {
      expect(isExternalInherited(member, index)).toBe(true);
    }
  });
});

it('treats members inherited from another documented package as external to the current package', () => {
  const project = {
    id: 1, name: 'Root', variant: 'project', children: [
      { id: 2, name: 'Base', variant: 'declaration', children: [
        { id: 3, name: 'run', variant: 'declaration' },
      ] },
      { id: 4, name: 'Player', variant: 'declaration', children: [
        { id: 5, name: 'run', variant: 'declaration', inheritedFrom: { target: 3 } },
      ] },
    ],
  };
  const packages = [
    { key: 'core', name: 'core', entries: [{ key: 'root', symbols: [{ name: 'Base', id: 2, kind: 128 }] }] },
    { key: 'player', name: 'player', entries: [{ key: 'root', symbols: [{ name: 'Player', id: 4, kind: 128 }] }] },
  ];
  const index = buildReflectionIndex(project, packages);

  expect(isExternalInherited(index.byId.get(5)!, index)).toBe(true);
  const samePackage = buildReflectionIndex(project, [{ ...packages[0]!, entries: [{ key: 'root', symbols: [
    ...packages[0]!.entries[0]!.symbols, ...packages[1]!.entries[0]!.symbols,
  ] }] }]);

  expect(isExternalInherited(samePackage.byId.get(5)!, samePackage)).toBe(false);
});
