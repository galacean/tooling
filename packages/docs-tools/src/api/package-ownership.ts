import type { JSONOutput } from 'typedoc';
import type { APIDocumentationPackage } from './assemble';

interface RecordValue { [key: string]: unknown }
function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Resolve dependency copies to declarations in their own package conversion.
 * TypeDoc may see both source and emitted declarations in separate TS programs.
 * Exact symbol identities win; a package-qualified name is usable only when it
 * identifies one declaration in the owning package (never a name-only match).
 */
export function canonicalizePackageReferences(
  project: JSONOutput.ProjectReflection,
  packages: APIDocumentationPackage[],
): JSONOutput.ProjectReflection {
  const symbols: Record<string, JSONOutput.ReflectionSymbolId> = project.symbolIdMap ?? {};
  const owners = new Map(packages.map(pkg => [pkg.name, pkg]));
  const candidates = new Map<string, Set<number>>();
  const exactKey = (symbol: JSONOutput.ReflectionSymbolId) =>
    JSON.stringify([symbol.packageName, symbol.packagePath, symbol.qualifiedName]);
  const nameKey = (symbol: JSONOutput.ReflectionSymbolId) =>
    JSON.stringify([symbol.packageName, symbol.qualifiedName]);
  const register = (key: string, id: number) => {
    const ids = candidates.get(key) ?? new Set<number>();

    ids.add(id);
    candidates.set(key, ids);
  };

  function visit(value: unknown, owner: string): void {
    if (Array.isArray(value)) {
      value.forEach(item => visit(item, owner));
    } else if (isRecord(value)) {
      // Inherited clones describe a child API, not the declaration's owner.
      if (isRecord(value['flags']) && value['flags']['isInherited'] === true) {
        return;
      }
      const id = value['id'];
      const symbol = typeof id === 'number' ? symbols[id] : undefined;

      if (symbol?.packageName === owner && typeof id === 'number' &&
        (value['variant'] === 'declaration' || value['variant'] === 'typeParam')) {
        register(exactKey(symbol), id);
        register(nameKey(symbol), id);
      }
      Object.values(value).forEach(item => visit(item, owner));
    }
  }
  for (const module of project.children ?? []) {
    if (owners.has(module.name)) {
      visit(module, module.name);
    }
  }
  const canonical = (target: number | JSONOutput.ReflectionSymbolId): number | undefined => {
    const symbol = typeof target === 'number' ? symbols[target] : target;

    if (symbol === undefined) {
      return undefined;
    }
    for (const key of [exactKey(symbol), nameKey(symbol)]) {
      const ids = candidates.get(key);

      if (ids?.size === 1) {
        return ids.values().next().value;
      }
    }

    return undefined;
  };

  function transform(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map(transform);
    }
    if (!isRecord(value)) {
      return value;
    }
    const output: RecordValue = {};

    for (const [key, child] of Object.entries(value)) {
      if (key === 'target' && (typeof child === 'number' ||
        (isRecord(child) && typeof child['packageName'] === 'string' &&
          typeof child['qualifiedName'] === 'string'))) {
        output[key] = canonical(child as number | JSONOutput.ReflectionSymbolId) ?? child;
      } else {
        output[key] = transform(child);
      }
    }

    return output;
  }

  return transform(project) as JSONOutput.ProjectReflection;
}
