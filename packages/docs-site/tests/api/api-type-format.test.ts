import { expect, test } from 'vitest';
import { formatSignature, typeText } from '@galacean/docs-site';
import { apiKindGroup, sortAPIReflections } from '../../src/components/api/api-reflection-kinds';

const intrinsic = (name: string) => ({ type: 'intrinsic', name });
const signature = (name: string, kind = 4096, type = 'void') => ({
  name, kind, variant: 'signature', flags: {}, parameters: [], type: intrinsic(type),
});
const text = (value: unknown) => formatSignature(value).map(part => part.text).join('');

test('distinguishes constructors and both accessor operations', () => {
  expect(text(signature('Widget', 16384, 'Widget'))).toBe('new Widget(): Widget');
  expect(text(signature('enabled', 524288, 'boolean'))).toBe('get enabled(): boolean');
  expect(text(signature('enabled', 1048576))).toBe('set enabled(): void');
  expect(apiKindGroup(512)).toBe('constructors');
  expect(apiKindGroup(262144)).toBe('accessors');
  expect(apiKindGroup(4)).toBe('namespaces');
  expect(sortAPIReflections([
    { name: 'run', kind: 2048 }, { name: 'enabled', kind: 262144 },
    { name: 'constructor', kind: 512 }, { name: 'name', kind: 1024 },
  ]).map(item => item.name)).toEqual(['constructor', 'name', 'enabled', 'run']);
});

test('preserves every call overload in a reflection type', () => {
  const result = typeText({ type: 'reflection', declaration: {
    signatures: [signature('__type', 4096, 'string'), signature('__type', 4096, 'number')],
  } });

  expect(result).toBe('{ (): string; (): number; }');
  expect(typeText({ type: 'reflection', declaration: {
    signatures: [signature('__type', 4096, 'string')],
  } })).toBe('() => string');
});

test('preserves field descriptions, optionality, readonly and inline accessors', () => {
  const result = typeText({ type: 'reflection', declaration: { children: [
    { name: 'offloadTexture', flags: { isReadonly: true, isOptional: true },
      type: intrinsic('boolean'), comment: { summary: [{ kind: 'text', text: 'Release textures.' }] } },
    { name: 'enabled', flags: {}, getSignature: signature('enabled', 524288, 'boolean') },
  ] } });

  expect(result).toContain('/** Release textures. */');
  expect(result).toContain('readonly offloadTexture?: boolean');
  expect(result).toContain('get enabled(): boolean');
  expect(result).not.toContain('unknown');
});

test('formats the leaf of nested function return types once', () => {
  let reads = 0;
  let type: unknown = {
    type: 'intrinsic',
    get name() {
      reads++;

      return 'void';
    },
  };

  for (let level = 0; level < 8; level++) {
    type = { type: 'reflection', declaration: {
      signatures: [{ ...signature('__type'), type }],
    } };
  }

  expect(typeText(type)).toBe('() => '.repeat(8) + 'void');
  expect(reads).toBe(1);
});
