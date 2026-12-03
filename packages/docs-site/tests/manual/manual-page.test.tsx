// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from '../router';
import { ManualPage } from '../../src/components/manual/manual-page';
import type {
  ManualPageDocument,
  ManualNavigationPage,
} from '../../src/manual/document';
import { buildManualTocTree } from '../../src/components/manual/manual-toc';
import { commonMessages } from '../../src/i18n/messages';

const messages = {
  ...commonMessages.en,
  manual: 'Manual',
  manualIntro: 'Manual introduction',
  loading: 'Loading',
  loadError: 'Load failed',
  loadErrorDescription: 'Please retry',
  notFound: 'Not found',
  previous: 'Previous',
  next: 'Next',
  contents: 'Contents',
  mobileDirectory: 'Directory',
  lastUpdated: 'Updated',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Copy failed',
};

const page = {
  text: '# Intro\n\n## First section\n\nText\n\n## Second section\n\nMore text',
  headings: [
    { title: 'Intro', level: 1 },
    { title: 'First section', level: 2 },
    { title: 'Second section', level: 2 },
  ],
};
const navigationPages: ManualNavigationPage[] = [
  { slug: 'intro', title: 'Intro', group: 'Getting Started' },
];
const loadOverview = async () => page;

function renderManualPage(
  onTitleChange?: (title: string) => void,
  pages: ManualNavigationPage[] = navigationPages,
  slugOverride?: string | null,
  onSidebarCollapsed?: (collapsed: boolean) => void,
  documentOverride: ManualPageDocument = page,
) {
  const slug = slugOverride === null ? undefined : (slugOverride ?? 'intro');

  render(
    <MemoryRouter initialEntries={[`/en/manual/${slug ?? ''}`]}>
      <ManualPage
        locale="en"
        slug={slug}
        {...(onTitleChange === undefined ? {} : { onTitleChange })}
        {...(onSidebarCollapsed === undefined ? {} : { onSidebarCollapsed })}
        messages={messages}
        getPageHref={(slug, anchor) => `/en/manual/${slug ?? ''}` + (anchor ? '#' + anchor : '')}
        loadNavigation={async () => pages}
        loadOverview={async () => documentOverride}
        loadPage={async () => documentOverride}
      />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ManualPage navigation', () => {
  it('renders collection headings without menu toggles or extra indentation and keeps source groups independent', async () => {
    renderManualPage(undefined, [
      { slug: 'overview', title: 'Overview', group: '', section: 'User documentation' },
      { slug: 'intro', title: 'Intro', group: 'Basics', section: 'User documentation' },
      { slug: 'developer-intro', title: 'Developer intro', group: 'Basics', section: 'Developer documentation' },
      { slug: 'changelog', title: 'Changelog', group: '', section: 'Developer documentation' },
    ]);
    await screen.findAllByRole('link', { name: 'Changelog' });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar')!;
    const mobile = document.querySelector<HTMLElement>('.manual-mobile-directory')!;

    for (const container of [sidebar, mobile]) {
      expect([...container.querySelectorAll('.manual-nav-section-heading')].map(heading => heading.textContent)).toEqual([
        'User documentation', 'Developer documentation',
      ]);
      expect(container.querySelectorAll('.manual-nav-section-heading button, .manual-nav-section-heading a')).toHaveLength(0);
      expect([...container.querySelectorAll('.manual-nav-group-heading')].map(button => button.textContent)).toEqual(['Basics', 'Basics']);
      expect(container.querySelector('.manual-nav-root-pages .manual-nav-row')?.getAttribute('style')).toContain('--manual-nav-depth: 0px');
      expect(container.querySelector('.manual-nav-group-heading')?.getAttribute('style')).toContain('--manual-nav-depth: 0px');
      expect([...container.querySelectorAll('a')].at(-1)?.textContent).toBe('Changelog');
    }
    const [userSection, developerSection] = [...sidebar.querySelectorAll<HTMLElement>('.manual-nav-section')];

    fireEvent.click(within(userSection!).getByRole('button', { name: 'Collapse menu Basics' }));
    expect(within(userSection!).queryByRole('link', { name: 'Intro' })).toBeNull();
    expect(within(developerSection!).getByRole('link', { name: 'Developer intro' })).toBeDefined();
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Collapse all' }));
    expect(within(sidebar).getByRole('link', { name: 'Overview' })).toBeDefined();
    expect(within(sidebar).getByRole('link', { name: 'Changelog' })).toBeDefined();
    expect(within(sidebar).getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
      'User documentation', 'Developer documentation',
    ]);
    expect(within(sidebar).getByRole('button', { name: 'Expand all' })).toBeDefined();
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Locate current page' }));
    expect(within(userSection!).getByRole('link', { name: 'Intro' })).toBeDefined();
    expect(within(developerSection!).queryByRole('link', { name: 'Developer intro' })).toBeNull();
  });

  it.each(['en', 'zh-CN'])('uses configured manual labels for %s', async locale => {
    const labels = {
      ...messages,
      mobileDirectory: 'Custom directory',
      contents: 'Custom outline',
      locateCurrentPage: 'Custom locate',
      collapseAll: 'Custom collapse all',
      expandAll: 'Custom expand all',
      hideOutline: 'Custom hide outline',
      expandOutline: 'Custom show outline',
      collapseDirectory: 'Custom collapse directory',
      expandDirectory: 'Custom expand directory',
      collapseMenu: 'Custom collapse menu',
      expandMenu: 'Custom expand menu',
      collapse: 'Custom collapse',
      expand: 'Custom expand',
      top: 'Custom top',
    };
    const { container } = render(
      <MemoryRouter initialEntries={[`/${locale}/manual/intro`]}>
        <ManualPage
          locale={locale}
          slug="intro"
          messages={labels}
          getPageHref={(slug, anchor) => `/${locale}/manual/${slug ?? ''}` + (anchor ? '#' + anchor : '')}
          loadNavigation={async () => navigationPages}
          loadOverview={loadOverview}
          loadPage={loadOverview}
        />
      </MemoryRouter>,
    );

    const sidebar = await screen.findByRole('navigation', { name: 'Custom directory' });
    const group = within(sidebar).getByRole('button', { name: 'Custom collapse menu Getting Started' });

    fireEvent.click(group);
    expect(within(sidebar).getByRole('button', { name: 'Custom expand menu Getting Started' })).toBeDefined();
    await screen.findByRole('button', { name: 'Custom collapse Intro' });
    const toc = container.querySelector<HTMLElement>('.manual-toc')!;

    expect(within(toc).getByText('Custom outline', { selector: 'strong' })).toBeDefined();
    expect(within(toc).getByRole('button', { name: 'Custom collapse Intro' })).toBeDefined();
    fireEvent.click(within(toc).getByRole('button', { name: 'Custom hide outline' }));
    expect(within(toc).getByRole('button', { name: 'Custom show outline' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Custom collapse directory' }));
    expect(screen.getByRole('button', { name: 'Custom expand directory' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Custom top' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Custom locate' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Custom collapse all' }).length).toBeGreaterThan(0);
  });

  it('reserves the same disclosure slot for leaf and parent outline rows', async () => {
    renderManualPage(undefined, navigationPages, undefined, undefined, {
      text: '',
      headings: [
        { title: 'Section', level: 2 },
        { title: 'Parent item', level: 3 },
        { title: 'Nested item', level: 4 },
        { title: 'Leaf item', level: 3 },
      ],
    });

    await screen.findByRole('link', { name: 'Leaf item' });
    const siblingRows = [
      ...document.querySelectorAll<HTMLElement>(
        '.manual-toc-row[data-depth="1"]',
      ),
    ];
    const slots = siblingRows.map(row =>
      row.querySelector<HTMLElement>(
        ':scope > .manual-toc-toggle, :scope > .manual-toc-spacer',
      ),
    );

    expect(siblingRows).toHaveLength(2);
    expect(siblingRows[0]?.style.getPropertyValue('--manual-toc-depth')).toBe(
      '17px',
    );
    expect(slots.every(slot => slot !== null)).toBe(true);
    expect(slots.map(slot => slot?.className)).toEqual([
      'manual-toc-toggle',
      'manual-toc-spacer',
    ]);
    expect(
      document
        .querySelector<HTMLElement>('.manual-toc-row[data-depth="2"]')
        ?.style.getPropertyValue('--manual-toc-depth'),
    ).toBe('34px');
  });

  it('omits empty headings without losing following titled descendants', () => {
    const tree = buildManualTocTree(
      [
        { title: 'Find inspiration', level: 3 },
        { title: '  ', level: 4 },
        { title: 'Reference image', level: 5 },
        { title: 'Test and launch', level: 2 },
        { title: 'Performance', level: 3 },
        { title: '', level: 3 },
        { title: 'Fix bugs', level: 3 },
      ],
      'manual',
    );

    expect(tree).toMatchObject([
      {
        title: 'Find inspiration',
        children: [{ title: 'Reference image', children: [] }],
      },
      {
        title: 'Test and launch',
        children: [
          { title: 'Performance', children: [] },
          { title: 'Fix bugs', children: [] },
        ],
      },
    ]);
  });

  it('reports the selected page title to the manual shell', async () => {
    const onTitleChange = vi.fn();

    renderManualPage(onTitleChange);

    await waitFor(() => {
      expect(onTitleChange).toHaveBeenLastCalledWith('Intro');
    });
  });

  it('hides the expand-all outline action when there are no nested headings', async () => {
    renderManualPage(undefined, navigationPages, undefined, undefined, {
      text: '# Intro',
      headings: [{ title: 'Intro', level: 1 }],
    });

    await screen.findByRole('heading', { name: 'Intro' });
    const toc = document.querySelector<HTMLElement>('.manual-toc');

    expect(toc).not.toBeNull();
    expect(
      within(toc!).queryByRole('button', { name: 'Collapse all' }),
    ).toBeNull();
    expect(
      within(toc!).getByRole('button', { name: 'Hide outline' }),
    ).not.toBeNull();
  });

  it('does not render the outline when there are no headings', async () => {
    renderManualPage(undefined, navigationPages, undefined, undefined, {
      text: '<article><p>Content without headings</p></article>',
      headings: [],
      format: 'html',
    });

    await screen.findByText('Content without headings');

    expect(document.querySelector('.manual-toc')).toBeNull();
  });

  it.each([
    [2, 3],
    [3, 4],
  ])(
    'starts the outline at H%i when no shallower heading exists',
    async (rootLevel, childLevel) => {
      renderManualPage(undefined, navigationPages, undefined, undefined, {
        text: '',
        headings: [
          { title: 'Section', level: rootLevel },
          { title: 'Detail', level: childLevel },
        ],
      });

      const rootLink = await screen.findByRole('link', { name: 'Section' });
      const childLink = await screen.findByRole('link', { name: 'Detail' });

      expect(
        rootLink.closest<HTMLElement>('.manual-toc-row')?.dataset['depth'],
      ).toBe('0');
      expect(
        childLink.closest<HTMLElement>('.manual-toc-row')?.dataset['depth'],
      ).toBe('1');
    },
  );

  it('uses the source HTML heading id for outline navigation', async () => {
    render(<section id="yuque-install-123">Host content using the same ID</section>);
    renderManualPage(undefined, navigationPages, undefined, undefined, {
      text: '<article><h1 id="yuque-install-123">Install</h1></article>',
      headings: [{ title: 'Install', level: 1, id: 'yuque-install-123' }],
      format: 'html',
    });

    const heading = await screen.findByRole('heading', { name: 'Install' });
    const scrollIntoView = vi.fn();

    Object.defineProperty(heading, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    const tocLink = await screen.findByRole('link', { name: 'Install' });

    expect(tocLink.getAttribute('href')).toBe(
      '/en/manual/intro#yuque-install-123',
    );
    fireEvent.click(tocLink);

    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledOnce();
    });
  });

  it('collapses and expands the directory sidebar', async () => {
    const onSidebarCollapsed = vi.fn();

    renderManualPage(undefined, navigationPages, undefined, onSidebarCollapsed);

    const collapseButton = await screen.findByRole('button', {
      name: 'Collapse directory',
    });

    expect(collapseButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(collapseButton);

    const expandButton = screen.getByRole('button', {
      name: 'Expand directory',
    });

    expect(expandButton.getAttribute('aria-expanded')).toBe('false');
    expect(
      document
        .querySelector('.manual-layout')
        ?.classList.contains('is-sidebar-collapsed'),
    ).toBe(true);
    await waitFor(() => {
      expect(onSidebarCollapsed).toHaveBeenLastCalledWith(true);
    });

    fireEvent.click(expandButton);

    expect(
      document
        .querySelector('.manual-layout')
        ?.classList.contains('is-sidebar-collapsed'),
    ).toBe(false);
    await waitFor(() => {
      expect(onSidebarCollapsed).toHaveBeenLastCalledWith(false);
    });
  });

  it('scrolls the manual article to the top with the shared action', async () => {
    renderManualPage();
    await screen.findByRole('heading', { name: 'Intro' });
    const article = document.querySelector<HTMLElement>('.manual-article');
    const scrollTo = vi.fn();

    expect(article).not.toBeNull();
    Object.defineProperty(article, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('hides the locate action on the manual overview', async () => {
    renderManualPage(undefined, navigationPages, null);

    await screen.findByRole('heading', { name: 'Intro' });
    await screen.findAllByRole('button', {
      name: 'Collapse menu Getting Started',
    });
    await screen.findByRole('heading', { name: 'Intro' });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    expect(
      within(sidebar!).queryByRole('button', { name: 'Locate current page' }),
    ).toBeNull();
    expect(
      within(sidebar!).getByRole('button', { name: 'Collapse all' }),
    ).not.toBeNull();
  });

  it('locates the current page without collapsing unrelated groups', async () => {
    renderManualPage(undefined, [
      { slug: 'intro', title: 'Intro', group: 'Getting Started' },
      { slug: 'reference', title: 'Reference entry', group: 'Reference' },
    ]);

    await screen.findAllByRole('button', {
      name: 'Collapse menu Getting Started',
    });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    const referenceToggle = await within(sidebar!).findByRole('button', {
      name: 'Collapse menu Reference',
    });

    fireEvent.click(
      within(sidebar!).getByRole('button', { name: 'Locate current page' }),
    );

    expect(referenceToggle.getAttribute('aria-expanded')).toBe('true');
    expect(
      within(sidebar!).getByRole('link', { name: 'Reference entry' }),
    ).not.toBeNull();
  });

  it('keeps ungrouped pages and repeated groups in source order', async () => {
    renderManualPage(
      undefined,
      [
        { slug: 'overview', title: 'Overview', group: '' },
        { slug: 'update-one', title: 'Update one', group: 'Updates' },
        { slug: 'standalone', title: 'Standalone', group: '' },
        { slug: 'basics', title: 'Basics', group: 'Basics' },
        { slug: 'update-two', title: 'Update two', group: 'Updates' },
      ],
      'overview',
    );

    await screen.findAllByRole('link', { name: 'Update two' });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    const overviewLink = within(sidebar!).getByRole('link', {
      name: 'Overview',
    });

    expect(overviewLink.closest('.manual-nav-root-pages')).not.toBeNull();
    expect(overviewLink.closest('.manual-nav-group')).toBeNull();

    expect(
      [...sidebar!.querySelectorAll('a, .manual-nav-group-heading')].map(item =>
        item.textContent?.trim(),
      ),
    ).toEqual([
      'Overview',
      'Updates',
      'Update one',
      'Standalone',
      'Basics',
      'Basics',
      'Updates',
      'Update two',
    ]);
  });

  it('keeps the previous article visible while the next page loads', async () => {
    const transitionPages = [
      { slug: 'intro', title: 'Intro', group: 'Getting Started' },
      { slug: 'details', title: 'Details', group: 'Getting Started' },
    ];
    let resolveNextPage: ((document: typeof page) => void) | undefined;
    const nextPage = new Promise<typeof page>(resolve => {
      resolveNextPage = resolve;
    });
    const loadPageForTransition = vi.fn((_locale: string, slug: string) =>
      slug === 'intro' ? Promise.resolve(page) : nextPage,
    );
    const onTitleChange = vi.fn();
    const renderAtSlug = (slug: string) => (
      <MemoryRouter initialEntries={['/en/manual/intro']}>
        <ManualPage
          locale="en"
          slug={slug}
          onTitleChange={onTitleChange}
          messages={messages}
          getPageHref={(value, anchor) => `/en/manual/${value ?? ''}` + (anchor ? '#' + anchor : '')}
          loadNavigation={async () => transitionPages}
          loadOverview={loadOverview}
          loadPage={loadPageForTransition}
        />
      </MemoryRouter>
    );
    const view = render(renderAtSlug('intro'));

    expect(
      await screen.findByRole('heading', { name: 'Intro' }),
    ).not.toBeNull();
    expect(onTitleChange).toHaveBeenLastCalledWith('Intro');
    onTitleChange.mockClear();
    const article = document.querySelector<HTMLElement>('.manual-article');
    const sidebar = document.querySelector('.manual-sidebar');

    expect(article).not.toBeNull();
    article!.scrollTop = 640;
    view.rerender(renderAtSlug('details'));
    expect(article!.scrollTop).toBe(0);
    await waitFor(() => {
      expect(loadPageForTransition).toHaveBeenLastCalledWith('en', 'details');
    });
    expect(screen.getByRole('heading', { name: 'Intro' })).not.toBeNull();
    expect(document.querySelector('.document-loading-inline')).toBeNull();
    expect(document.querySelector('.manual-sidebar')).toBe(sidebar);
    expect(
      document.querySelector('.manual-sidebar-nav a[aria-current="page"]')
        ?.textContent,
    ).toBe('Intro');
    expect(onTitleChange).not.toHaveBeenCalled();

    resolveNextPage?.({
      text: '# Details\n\nNext page content',
      headings: [{ title: 'Details', level: 1 }],
    });

    expect(
      await screen.findByRole('heading', { name: 'Details' }),
    ).not.toBeNull();
    await waitFor(() => {
      expect(
        document.querySelector('.manual-sidebar-nav a[aria-current="page"]')
          ?.textContent,
      ).toBe('Details');
      expect(onTitleChange).toHaveBeenLastCalledWith('Details');
    });
  });

  it('keeps the selected chapter when an earlier request finishes last', async () => {
    const loadNavigation = async () => [
      ...navigationPages,
      { slug: 'details', title: 'Details', group: 'Getting Started' },
    ];
    let finishIntro!: (value: typeof page) => void;
    const pendingIntro = new Promise<typeof page>(resolve => { finishIntro = resolve; });
    const loadPage = vi.fn(async (_locale: string, slug: string) =>
      slug === 'intro' ? pendingIntro : { text: '# Details', headings: [] },
    );
    const renderChapter = (slug: string) => (
      <ManualPage
        locale="en"
        slug={slug}
        messages={messages}
        getPageHref={value => '/guide/' + (value ?? '')}
        loadNavigation={loadNavigation}
        loadOverview={loadOverview}
        loadPage={loadPage}
      />
    );
    const view = render(renderChapter('intro'));

    await waitFor(() => expect(loadPage).toHaveBeenCalledWith('en', 'intro'));
    view.rerender(renderChapter('details'));
    await screen.findByRole('heading', { name: 'Details' });
    await act(async () => {
      finishIntro(page);
      await pendingIntro;
    });
    expect(screen.getByRole('heading', { name: 'Details' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Intro' })).toBeNull();
  });

  it('scrolls the article over a short outline and the outline when it overflows', async () => {
    renderManualPage();
    await screen.findByRole('heading', { name: 'Intro' });

    const article = document.querySelector<HTMLElement>('.manual-article');
    const toc = document.querySelector<HTMLElement>('.manual-toc');
    const articleScrollBy = vi.fn();
    const tocScrollBy = vi.fn();

    expect(article).not.toBeNull();
    expect(toc).not.toBeNull();
    toc!.style.overflowY = 'auto';
    Object.defineProperty(article!, 'scrollBy', {
      configurable: true,
      value: articleScrollBy,
    });
    Object.defineProperty(toc!, 'scrollBy', {
      configurable: true,
      value: tocScrollBy,
    });
    Object.defineProperty(toc!, 'scrollHeight', {
      configurable: true,
      value: 100,
    });
    Object.defineProperty(toc!, 'clientHeight', {
      configurable: true,
      value: 400,
    });

    const articleWheel = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
    });

    toc!.dispatchEvent(articleWheel);

    expect(articleScrollBy).toHaveBeenCalledWith({
      top: 120,
      behavior: 'auto',
    });

    Object.defineProperty(toc!, 'scrollHeight', {
      configurable: true,
      value: 500,
    });
    const tocWheel = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
    });

    toc!.dispatchEvent(tocWheel);

    expect(articleScrollBy).toHaveBeenCalledTimes(1);
    expect(tocScrollBy).not.toHaveBeenCalled();
  });

  it('renders nested pages with a Remix disclosure icon and depth-based indent', async () => {
    renderManualPage(undefined, [
      { slug: 'intro', title: 'Intro', group: 'Getting Started' },
      {
        slug: 'details',
        title: 'Details',
        group: 'Getting Started',
        parent: 'intro',
      },
    ]);
    await screen.findAllByRole('button', {
      name: 'Collapse menu Getting Started',
    });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    const expandPage = await within(sidebar!).findByRole('button', {
      name: 'Expand menu Intro',
    });

    expect(
      expandPage.querySelector('[data-icon="chevronDown"]'),
    ).not.toBeNull();
    fireEvent.click(expandPage);
    const nestedPage = await within(sidebar!).findByRole('link', {
      name: 'Details',
    });
    const nestedRow = nestedPage.closest<HTMLElement>('.manual-nav-row');

    expect(nestedRow?.style.getPropertyValue('--manual-nav-depth')).toBe(
      '24px',
    );
    expect(nestedPage.querySelector('.manual-nav-item-indent')).not.toBeNull();
  });

  it('toggles groups and follows the current heading while scrolling', async () => {
    renderManualPage();

    await screen.findAllByRole('button', {
      name: 'Collapse menu Getting Started',
    });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    const navigation = sidebar!.querySelector<HTMLElement>(
      '.manual-sidebar-nav',
    );
    const sidebarLabel = sidebar!.querySelector<HTMLElement>(
      '.manual-sidebar-label',
    );
    const sidebarTitle = sidebarLabel?.querySelector(
      '.manual-sidebar-label-title',
    );

    expect(navigation).not.toBeNull();
    expect(sidebarLabel?.tagName).toBe('DIV');
    expect(sidebarTitle?.tagName).toBe('DIV');
    expect(
      sidebarTitle?.querySelector('[data-icon="directory"]'),
    ).not.toBeNull();
    expect(sidebar!.querySelector('.manual-sidebar-home')).toBeNull();
    expect(
      navigation!.contains(sidebar!.querySelector('.manual-sidebar-label')),
    ).toBe(false);
    const groupToggle = await within(sidebar!).findByRole('button', {
      name: 'Collapse menu Getting Started',
    });

    expect(
      groupToggle.querySelector('[data-icon="chevronDown"]'),
    ).not.toBeNull();
    expect(groupToggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(groupToggle);
    expect(groupToggle.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(sidebar!).queryByRole('link', { name: 'Intro', current: 'page' }),
    ).toBeNull();
    fireEvent.click(groupToggle);
    expect(
      await within(sidebar!).findByRole('link', {
        name: 'Intro',
        current: 'page',
      }),
    ).not.toBeNull();

    await screen.findByRole('heading', { name: 'Second section' });
    const firstSection = document.getElementById('first-section');
    const secondSection = document.getElementById('second-section');

    expect(firstSection).not.toBeNull();
    expect(secondSection).not.toBeNull();
    const firstSectionBounds = vi
      .spyOn(firstSection!, 'getBoundingClientRect')
      .mockReturnValue({ top: 100 } as DOMRect);

    vi.spyOn(secondSection!, 'getBoundingClientRect').mockReturnValue({
      top: 400,
    } as DOMRect);

    const article = document.querySelector<HTMLElement>('.manual-article');

    expect(article).not.toBeNull();
    vi.useFakeTimers();
    article!.dispatchEvent(new Event('scroll'));
    document.querySelector('.manual-layout')?.dispatchEvent(new Event('scroll'));

    expect(firstSectionBounds).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16);
    });
    expect(firstSectionBounds).toHaveBeenCalledTimes(1);
    vi.useRealTimers();

    await waitFor(() => {
      expect(
        screen
          .getByRole('link', { name: 'First section' })
          .getAttribute('aria-current'),
      ).toBe('location');
    });
    expect(
      screen
        .getByRole('link', { name: 'Second section' })
        .getAttribute('aria-current'),
    ).toBeNull();
  });

  it('collapses, locates, and restores the navigation and outline', async () => {
    renderManualPage();

    await screen.findAllByRole('button', {
      name: 'Collapse menu Getting Started',
    });
    await screen.findByRole('heading', { name: 'Intro' });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');
    const toc = document.querySelector<HTMLElement>('.manual-toc');

    expect(sidebar).not.toBeNull();
    expect(toc).not.toBeNull();

    const collapseGroup = within(sidebar!).getByRole('button', {
      name: 'Collapse menu Getting Started',
    });

    fireEvent.click(
      within(sidebar!).getByRole('button', { name: 'Collapse all' }),
    );

    expect(collapseGroup.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(sidebar!).queryByRole('link', { name: 'Intro', current: 'page' }),
    ).toBeNull();
    const expandAll = within(sidebar!).getByRole('button', {
      name: 'Expand all',
    });

    expect(expandAll.querySelector('[data-icon="expand"]')).not.toBeNull();
    fireEvent.click(expandAll);
    expect(collapseGroup.getAttribute('aria-expanded')).toBe('true');
    expect(
      within(sidebar!).getByRole('button', { name: 'Collapse all' }),
    ).not.toBeNull();
    fireEvent.click(
      within(sidebar!).getByRole('button', { name: 'Collapse all' }),
    );
    expect(collapseGroup.getAttribute('aria-expanded')).toBe('false');

    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);

      return 1;
    });
    fireEvent.click(
      within(sidebar!).getByRole('button', { name: 'Locate current page' }),
    );

    expect(
      await within(sidebar!).findByRole('link', {
        name: 'Intro',
        current: 'page',
      }),
    ).not.toBeNull();
    expect(
      within(sidebar!)
        .getByRole('button', { name: 'Collapse menu Getting Started' })
        .getAttribute('aria-expanded'),
    ).toBe('true');

    fireEvent.click(within(toc!).getByRole('button', { name: 'Collapse all' }));
    expect(
      within(toc!).queryByRole('link', { name: 'First section' }),
    ).toBeNull();
    const expandOutline = within(toc!).getByRole('button', {
      name: 'Expand all',
    });

    expect(expandOutline.querySelector('[data-icon="expand"]')).not.toBeNull();
    fireEvent.click(expandOutline);
    expect(
      await within(toc!).findByRole('link', { name: 'First section' }),
    ).not.toBeNull();
    fireEvent.click(within(toc!).getByRole('button', { name: 'Collapse all' }));
    expect(
      within(toc!).queryByRole('link', { name: 'First section' }),
    ).toBeNull();
    fireEvent.click(within(toc!).getByRole('button', { name: 'Hide outline' }));
    expect(toc!.classList.contains('is-hidden')).toBe(true);
    expect(toc!.classList.contains('is-hover-suppressed')).toBe(true);
    expect(toc!.querySelector('.manual-toc-panel')).not.toBeNull();
    expect(
      toc!.querySelector('.manual-toc-row[data-depth="0"]'),
    ).not.toBeNull();
    fireEvent.pointerLeave(toc!);
    expect(toc!.classList.contains('is-hover-suppressed')).toBe(false);

    const showOutline = within(toc!).getByRole('button', {
      name: 'Show outline',
    });

    expect(showOutline.querySelector('[data-icon="eye"]')).not.toBeNull();
    fireEvent.click(showOutline);
    expect(toc!.classList.contains('is-hidden')).toBe(false);
    fireEvent.click(within(toc!).getByRole('button', { name: 'Expand Intro' }));

    expect(
      await within(toc!).findByRole('link', { name: 'First section' }),
    ).not.toBeNull();
  });
});
