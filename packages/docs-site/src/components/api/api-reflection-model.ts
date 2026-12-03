interface ReflectionMember {
  id: number;
  flags: { isInherited?: boolean };
}

function inheritedFromType(
  member: ReflectionMember,
  parentType: unknown,
): boolean {
  if (
    parentType === null ||
    typeof parentType !== 'object' ||
    !('type' in parentType) ||
    parentType.type !== 'reference' ||
    !('name' in parentType) ||
    typeof parentType.name !== 'string'
  ) {
    return false;
  }

  const inheritedFrom = (member as { inheritedFrom?: unknown }).inheritedFrom;

  if (
    inheritedFrom === null ||
    typeof inheritedFrom !== 'object' ||
    !('type' in inheritedFrom) ||
    inheritedFrom.type !== 'reference' ||
    !('name' in inheritedFrom) ||
    typeof inheritedFrom.name !== 'string'
  ) {
    return false;
  }

  const sourceName = inheritedFrom.name;
  const separator = sourceName.lastIndexOf('.');

  if (separator <= 0) {
    return false;
  }

  const ownerName = sourceName.slice(0, separator);
  const parentName = parentType.name;

  return ownerName === parentName || ownerName.endsWith(`.${parentName}`);
}

export function partitionInheritedMembers<T extends ReflectionMember>(
  members: T[],
  extendedTypes: unknown[],
): {
  inheritedByType: T[][];
  inheritedMemberIds: Set<number>;
} {
  const inheritedMembers = members.filter(member => member.flags.isInherited === true);
  const inheritedByType = extendedTypes.map(() => [] as T[]);
  const inheritedMemberIds = new Set<number>();

  for (const member of inheritedMembers) {
    const matchingTypes = extendedTypes
      .map((type, index) => inheritedFromType(member, type) ? index : -1)
      .filter(index => index >= 0);

    if (matchingTypes.length === 1) {
      const index = matchingTypes[0];

      if (index !== undefined) {
        inheritedByType[index]?.push(member);
        inheritedMemberIds.add(member.id);
      }
    }
  }

  return { inheritedByType, inheritedMemberIds };
}
