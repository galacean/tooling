import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { usePageEnvironment } from '../../providers/page';
import { DocumentBoundary } from '../../providers/root';
import { DocsSidebarCollapse } from '../shared/docs-sidebar-collapse';
import { Icon } from '../shared/icon';

export interface DocsPageLayoutProps {
  locale?: string;
  title: string;
  sidebarLabel: string;
  sidebar: ReactNode;
  children: ReactNode;
}

/** A custom document workspace using the site's sidebar sizing and collapse controls. */
export function DocsPageLayout({ locale, title, sidebarLabel, sidebar, children }: DocsPageLayoutProps) {
  const { locale: language, messages, shell } = usePageEnvironment(locale);
  const [collapsed, setCollapsed] = useState(false);
  const sidebarId = useId();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navId = useId();
  const setTitle = shell?.setTitle;
  const setSidebarCollapsed = shell?.setSidebarCollapsed;

  useEffect(() => {
    setTitle?.(title);
  }, [setTitle, title]);
  useEffect(() => {
    setSidebarCollapsed?.(collapsed);
  }, [setSidebarCollapsed, collapsed]);

  return (
    <DocumentBoundary locale={language}>
      <main className={`docs-page-layout${collapsed ? ' is-sidebar-collapsed' : ''}`}>
        <aside className="docs-page-sidebar docs-navigation docs-mobile-navigation" id={sidebarId}>
          <div className="docs-page-sidebar-label"><Icon name="directory" />{sidebarLabel}</div>
          <button
            type="button"
            className="docs-page-mobile-toggle"
            aria-expanded={mobileOpen}
            aria-controls={navId}
            onClick={() => setMobileOpen(open => !open)}
          >
            <Icon name={mobileOpen ? 'chevronDown' : 'chevronRight'} />{sidebarLabel}
          </button>
          <nav
            id={navId}
            aria-label={sidebarLabel}
            onClick={event => {
              if (mobileOpen && event.target instanceof Element && event.target.closest('a')) {
                setMobileOpen(false);
              }
            }}
          >
            {sidebar}
          </nav>
        </aside>
        <DocsSidebarCollapse
          className="docs-sidebar-collapse-region--page"
          controlsId={sidebarId}
          expanded={!collapsed}
          label={collapsed ? messages.expandDirectory : messages.collapseDirectory}
          onToggle={() => setCollapsed(value => !value)}
        />
        <div className="docs-page-body">{children}</div>
      </main>
    </DocumentBoundary>
  );
}
