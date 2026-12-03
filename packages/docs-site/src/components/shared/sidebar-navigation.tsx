import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { DocsLink } from '../../routing/navigation';
import type { DocsLinkProps } from '../../routing/navigation';
import { Icon } from './icon';

export function DocsSidebarGroup({ title, expanded, onToggle, depth = 0, toggleLabel, children }: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  depth?: number;
  toggleLabel?: string;
  children: ReactNode;
}) {
  const id = useId();

  return (
    <section className="manual-nav-group">
      <button
        type="button"
        className="manual-nav-group-heading"
        style={{ '--manual-nav-depth': `${depth * 24}px` } as CSSProperties}
        aria-label={toggleLabel}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={onToggle}
      >
        <span className="manual-nav-group-surface">
          <span className="manual-nav-group-chevron">
            <Icon name="chevronDown" style={{ width: 16, height: 16 }} />
          </span>
          <span className="manual-nav-group-title">{title}</span>
        </span>
      </button>
      <div id={id} hidden={!expanded}>{expanded && children}</div>
    </section>
  );
}

export function DocsSidebarLink({ label, trailing, toggle, depth = 0, ...link }: Omit<DocsLinkProps, 'children'> & {
  label: string;
  trailing?: ReactNode;
  toggle?: ReactNode;
  depth?: number;
}) {
  return (
    <div className="manual-nav-row" style={{ '--manual-nav-depth': `${depth * 24}px` } as CSSProperties}>
      <DocsLink title={label} {...link}>
        <span className="manual-nav-item-indent" aria-hidden="true" />
        <span className="manual-nav-item-title">{label}</span>
        {trailing}
      </DocsLink>
      {toggle}
    </div>
  );
}
