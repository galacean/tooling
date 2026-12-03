export type APIKindGroup =
  | 'modules'
  | 'namespaces'
  | 'constructors'
  | 'accessors'
  | 'signatures'
  | 'parameters'
  | 'generics'
  | 'references'
  | 'documents'
  | 'functions'
  | 'interfaces'
  | 'types'
  | 'classes'
  | 'variables'
  | 'enums'
  | 'properties'
  | 'methods'
  | 'members'
  | 'other';

const groups: Record<number, APIKindGroup> = {
  2: 'modules',
  4: 'namespaces',
  512: 'constructors',
  262144: 'accessors',
  4096: 'signatures',
  8192: 'signatures',
  16384: 'signatures',
  524288: 'signatures',
  1048576: 'signatures',
  32768: 'parameters',
  131072: 'generics',
  4194304: 'references',
  8388608: 'documents',
  64: 'functions',
  256: 'interfaces',
  2097152: 'types',
  128: 'classes',
  32: 'variables',
  8: 'enums',
  16: 'members',
  1024: 'properties',
  2048: 'methods',
};

export function apiKindGroup(kind: number): APIKindGroup {
  return groups[kind] ?? 'other';
}

// A semantic order shared by navigation, overview, and detail sections.
const groupOrder: APIKindGroup[] = [
  'modules', 'namespaces', 'classes', 'interfaces', 'types', 'enums',
  'variables', 'functions', 'constructors', 'properties', 'accessors',
  'methods', 'members', 'signatures', 'parameters', 'generics',
  'references', 'documents', 'other',
];

export function sortAPIReflections<T extends { kind: number; name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) =>
    groupOrder.indexOf(apiKindGroup(a.kind)) - groupOrder.indexOf(apiKindGroup(b.kind)) ||
    a.name.localeCompare(b.name, 'en'),
  );
}

export function groupAPIReflections<T extends { kind: number }>(
  members: readonly T[],
  getGroupLabel: (kind: number) => string,
): [string, T[]][] {
  const groups = new Map<string, T[]>();

  for (const member of members) {
    const label = getGroupLabel(member.kind);
    const group = groups.get(label);

    if (group === undefined) {
      groups.set(label, [member]);
    } else {
      group.push(member);
    }
  }

  return [...groups];
}
