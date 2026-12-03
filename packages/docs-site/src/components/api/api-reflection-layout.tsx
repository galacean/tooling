import type { ReactNode } from 'react';
import { DocsLink as Link } from '../../routing/navigation';

export interface APIReflectionLayoutProps {
  children: ReactNode;
}

export interface APIReflectionMember {
  id: string;
  name: string;
  href: string;
  kindLabel: ReactNode;
  optional?: boolean;
  headerContent?: ReactNode;
  children?: ReactNode;
}

export interface APIReflectionGroup {
  id: string;
  label: string;
  members: APIReflectionMember[];
}

export interface APIReflectionSectionsProps {
  overviewLabel: string;
  reflectionLabel: ReactNode;
  relations?: APIReflectionRelation[];
  overviewGroups?: APIReflectionGroup[];
  groups: APIReflectionGroup[];
}

export interface APIReflectionRelation {
  id: string;
  label: ReactNode;
  types: APIReflectionRelationType[];
}

export interface APIReflectionRelationType {
  content: ReactNode;
  inheritedGroups?: APIReflectionGroup[];
}

function APIOverviewBranch({
  label,
  children,
  defaultOpen = false,
}: {
  label: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen}>
      <summary>{label}</summary>
      <ul>{children}</ul>
    </details>
  );
}

export function APIReflectionLayout({ children }: APIReflectionLayoutProps) {
  return (
    <div className="api-detail">
      <div className="api-detail-main">{children}</div>
    </div>
  );
}

export function APIReflectionSections({
  overviewLabel,
  reflectionLabel,
  relations = [],
  overviewGroups,
  groups,
}: APIReflectionSectionsProps) {
  const directoryGroups = overviewGroups ?? groups;
  const memberCount = groups.reduce(
    (count, group) => count + group.members.length,
    0,
  );

  return (
    <>
      <h3 id="api-overview">{overviewLabel}</h3>
      <div className="api-overview">
        <ul className="api-overview-tree">
          <li>
            {relations.length > 0 && (
              <ul className="api-overview-top">
                {relations.map(relation => (
                  <li key={relation.id}>
                    <APIOverviewBranch label={relation.label} defaultOpen>
                      {relation.types.map((type, index) => (
                        <li key={index}>
                          {type.inheritedGroups !== undefined &&
                          type.inheritedGroups.length > 0 ? (
                            <APIOverviewBranch label={type.content}>
                              {type.inheritedGroups.map(group => (
                                <li key={group.id}>
                                  <APIOverviewBranch label={group.label}>
                                    {group.members.map(member => (
                                      <li key={member.id}>
                                        <Link to={member.href}>
                                          {member.kindLabel} {member.name}
                                        </Link>
                                      </li>
                                    ))}
                                  </APIOverviewBranch>
                                </li>
                              ))}
                            </APIOverviewBranch>
                          ) : (
                            <span className="api-overview-node">
                              {type.content}
                            </span>
                          )}
                        </li>
                      ))}
                    </APIOverviewBranch>
                  </li>
                ))}
              </ul>
            )}
            <strong className="api-overview-root">{reflectionLabel}</strong>
            {directoryGroups.length > 0 && (
              <ul className="api-overview-bottom">
                {directoryGroups.map(group => (
                  <li key={group.id}>
                    <APIOverviewBranch label={group.label}>
                      {group.members.map(member => (
                        <li key={member.id}>
                          <Link to={member.href}>
                            {member.kindLabel} {member.name}
                          </Link>
                        </li>
                      ))}
                    </APIOverviewBranch>
                  </li>
                ))}
              </ul>
            )}
          </li>
        </ul>
      </div>
      {memberCount > 0 && <hr className="api-divider" />}
      {groups.length > 0 && (
        <div className="api-member-groups">
          {groups.map(group => (
            <section className="api-member-group" id={group.id} key={group.id}>
              <h2>{group.label}</h2>
              <div className="api-member-list">
                {group.members.map(member => (
                  <article
                    key={member.id}
                    id={member.name}
                    className="api-member-card"
                  >
                    <header>
                      <Link to={member.href} className="api-anchor-link">
                        #
                      </Link>
                      {member.kindLabel}
                      <h3>
                        {member.name}
                        {member.optional === true ? '?' : ''}
                      </h3>
                      {member.headerContent}
                    </header>
                    {member.children}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
