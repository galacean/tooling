import { expect, test } from 'vitest';
import type { JSONOutput } from 'typedoc';
import { canonicalizePackageReferences } from '../src/api/package-ownership';
import type { APIDocumentationPackage } from '../src/api/assemble';

const symbol = (packageName: string, packagePath: string, qualifiedName: string) => ({ packageName, packagePath, qualifiedName });
const reflection = (id: number, name: string, extra = {}) => ({ id, name, variant: 'declaration', kind: 128, flags: {}, ...extra });

test('links dependency declarations and members to their source owner across source and emitted programs', () => {
  const input = {
    id: 1, name: 'Root', variant: 'project', kind: 1, flags: {},
    symbolIdMap: {
      3: symbol('core', 'dist/base.d.ts', 'Base'),
      4: symbol('core', 'dist/base.d.ts', 'Base.run'),
      7: symbol('core', 'src/base.ts', 'Base'),
      8: symbol('core', 'src/base.ts', 'Base.run'),
      10: symbol('core', 'src/base.ts', 'Base'),
    },
    children: [
      reflection(2, 'player', { children: [
        reflection(3, 'Base', { children: [reflection(4, 'run')] }),
        reflection(5, 'Player', { extendedTypes: [{ type: 'reference', name: 'Base', target: 3 }], children: [
          reflection(9, 'run', { inheritedFrom: { type: 'reference', name: 'Base.run', target: 4 }, flags: { isInherited: true } }),
        ] }),
      ] }),
      reflection(6, 'core', { children: [reflection(7, 'Base', { children: [reflection(8, 'run'), reflection(11, 'constructor', { signatures: [reflection(10, 'Base', { variant: 'signature', kind: 16384 })] })] })] }),
    ],
  } as unknown as JSONOutput.ProjectReflection;
  const packages = ['player', 'core'].map(name => ({ name })) as APIDocumentationPackage[];
  const output = canonicalizePackageReferences(input, packages);
  const player = output.children![0]!.children![1]!;

  expect(player.extendedTypes).toMatchObject([{ target: 7 }]);
  expect(player.children![0]!.inheritedFrom).toMatchObject({ target: 8 });
  expect(input.children![0]!.children![1]!.extendedTypes).toMatchObject([{ target: 3 }]);
});

test('keeps ambiguous package-qualified names unresolved and never matches names across packages', () => {
  const input = {
    id: 1, name: 'Root', variant: 'project', kind: 1, flags: {},
    symbolIdMap: {
      3: symbol('core', 'dist/a.d.ts', 'Base'),
      7: symbol('core', 'src/a.ts', 'Base'),
      8: symbol('core', 'src/b.ts', 'Base'),
      9: symbol('third-party', 'index.d.ts', 'Base'),
    },
    children: [reflection(2, 'core', { children: [reflection(7, 'Base'), reflection(8, 'Base')] }),
      reflection(4, 'player', { type: { type: 'reference', name: 'Base', target: 3 }, extendedTypes: [{ type: 'reference', name: 'Base', target: 9 }] })],
  } as unknown as JSONOutput.ProjectReflection;
  const output = canonicalizePackageReferences(input, [{ name: 'core' }] as APIDocumentationPackage[]);

  expect(output.children![1]!.type).toMatchObject({ target: 3 });
  expect(output.children![1]!.extendedTypes).toMatchObject([{ target: 9 }]);
});
