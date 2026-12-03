import { useMemo, useState } from 'react';
import type { ManualNavigationPage } from '../../manual/document';
import { buildManualNavigationSections, flattenManualGroups, getPagesInGroups } from './manual-navigation';
import type { ManualNavigationGroup, ManualNavigationNode } from './manual-navigation';

export function useManualNavigation(pages: ManualNavigationPage[] | undefined, displayedSlug: string | undefined) {
  const sections = useMemo(() => buildManualNavigationSections(pages ?? []), [pages]);
  const groups = sections.flatMap(section => section.groups);
  const allGroups = flattenManualGroups(groups);
  const collapsibleGroups = allGroups.filter(group => group.title !== '');
  const collapsiblePages = getPagesInGroups(groups).filter(page => page.children.length > 0);
  const [expandedPages, setExpandedPages] = useState<Record<string, boolean>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const containsCurrentPage = (page: ManualNavigationNode): boolean =>
    page.slug === displayedSlug || page.children.some(containsCurrentPage);
  const containsCurrentGroupPage = (group: ManualNavigationGroup): boolean =>
    group.pages.some(containsCurrentPage) || group.groups.some(containsCurrentGroupPage);
  const isPageExpanded = (page: ManualNavigationNode) =>
    expandedPages[page.slug] ?? page.children.some(containsCurrentPage);
  const isGroupExpanded = (group: ManualNavigationGroup) => expandedGroups[group.key] ?? true;
  const fullyCollapsed = (collapsibleGroups.length > 0 || collapsiblePages.length > 0) &&
    !collapsibleGroups.some(isGroupExpanded) && !collapsiblePages.some(isPageExpanded);

  function toggleAll() {
    setExpandedGroups(Object.fromEntries(allGroups.map(group => [group.key, fullyCollapsed])));
    setExpandedPages(Object.fromEntries(collapsiblePages.map(page => [page.slug, fullyCollapsed])));
  }

  function expandCurrentPage() {
    setExpandedGroups(current => ({
      ...current,
      ...Object.fromEntries(collapsibleGroups.filter(containsCurrentGroupPage).map(group => [group.key, true])),
    }));
    setExpandedPages(current => ({
      ...current,
      ...Object.fromEntries(collapsiblePages.filter(page => page.children.some(containsCurrentPage)).map(page => [page.slug, true])),
    }));
  }

  return {
    sections,
    fullyCollapsed,
    isPageExpanded,
    isGroupExpanded,
    togglePage(page: ManualNavigationNode) {
      const expanded = !isPageExpanded(page);

      setExpandedPages(current => ({ ...current, [page.slug]: expanded }));
    },
    toggleGroup(group: ManualNavigationGroup) {
      const expanded = !isGroupExpanded(group);

      setExpandedGroups(current => ({ ...current, [group.key]: expanded }));
    },
    expandCurrentPage,
    toggleAll,
  };
}
