import { apiKindGroup } from './api-reflection-kinds';
import type { APIKindGroup } from './api-reflection-kinds';

const letters: Record<APIKindGroup, string> = {
  modules: 'M',
  namespaces: 'N',
  constructors: 'C',
  accessors: 'A',
  signatures: 'S',
  parameters: 'P',
  generics: 'T',
  references: 'R',
  documents: 'D',
  functions: 'F',
  interfaces: 'I',
  types: 'T',
  classes: 'C',
  variables: 'V',
  enums: 'E',
  properties: 'P',
  methods: 'M',
  members: 'E',
  other: '·',
};

export function APIKindLabel({
  kind,
  label,
  compact = false,
}: {
  kind: number;
  label: string;
  compact?: boolean;
}) {
  const group = apiKindGroup(kind);

  return (
    <span
      className={`api-kind-label api-kind-${group}${compact ? ' is-compact' : ''}`}
      title={label}
    >
      {compact ? letters[group] : label}
    </span>
  );
}
