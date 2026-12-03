import { PageContext } from '../../src/providers/page';
// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes,
  useNavigate,
  useLocation,
  useParams,
} from '../router';
import { useDocsNavigation } from '../../src/routing/navigation';
import { SiteShell } from '../../src/components/site/site-shell';
import type {
  SiteShellMessages,
} from '../../src/components/site/site-shell';
import { SearchPanel } from '../../src/components/search/search-panel';
import type { SearchResult } from '../../src/search';
import { resolveDocsSiteStorageKeys } from '../../src/config/resolve';
import { commonMessages } from '../../src/i18n/messages';

const messages: SiteShellMessages = {
  ...commonMessages.en,
  search: 'Search',
  close: 'Close',
  searchPlaceholder: 'Search docs',
  manualSearchPlaceholder: 'Search manuals',
  storageError: 'Storage error',
  loading: 'Loading',
  loadError: 'Unable to load',
  retry: 'Retry',
  history: 'Recent searches',
  clear: 'Clear',
  searchHistoryEmpty: 'No recent searches',
  noResults: 'No results',
  delete: 'Delete',
  api: 'API',
  manual: 'Manual',
  menu: 'Menu',
  theme: 'Theme',
  system: 'System',
  light: 'Light',
  dark: 'Dark',
  language: 'Language',
};

function CurrentLocation() {
  const location = useLocation();

  return (
    <output>{`${location.pathname}${location.search}${location.hash}`}</output>
  );
}

function RoutedManualPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { setTitle: setManualPageTitle, setSidebarCollapsed: setManualSidebarCollapsed } = useContext(PageContext)!;

  useEffect(() => {
    setManualPageTitle(slug ?? 'Manual');
  }, [setManualPageTitle, slug]);

  return (
    <aside className="manual-sidebar">
      <button type="button" onClick={() => setManualSidebarCollapsed(true)}>
        Collapse directory
      </button>
      <button
        type="button"
        onClick={() => {
          void navigate(`/en/manual/${slug === 'first' ? 'second' : 'first'}`);
        }}
      >
        Next page
      </button>
      <span>{slug}</span>
    </aside>
  );
}

function RoutedSiteShell({
  pageKind = 'manual',
  includeAPI = true,
  includeSearchHistory = true,
  messageOverrides = {},
}: {
  pageKind?: 'manual' | 'api' | 'other';
  includeAPI?: boolean;
  includeSearchHistory?: boolean;
  messageOverrides?: Partial<SiteShellMessages>;
} = {}) {
  const { locale = 'en' } = useParams();
  const navigation = useDocsNavigation();
  const locales = [
    { value: 'en', label: 'English' },
    { value: 'zh-CN', label: '简体中文' },
  ];

  return (
    <SiteShell
      navigation={navigation}
      locale={locale}
      messages={{ ...messages, ...messageOverrides }}
      brand={{label: 'Example Docs', mark: {
        light: '/artis-logo.svg',
        dark: '/artis-logo-dark.svg',
      }, docsMark: {
        light: '/brand/artis-mark-light.svg',
        dark: '/brand/artis-mark-dark.svg',
      }}}
      storageKeys={resolveDocsSiteStorageKeys({
        locale: 'example:docs:locale',
        theme: 'example:docs:theme',
        ...(includeSearchHistory
          ? { searchHistory: 'example:docs:search' }
          : {}),
      })}
      menu={[
        { key: 'home', label: messageOverrides?.home ?? messages.home, to: `/${locale}`, end: true },
        { key: 'manual', label: 'Manual', to: `/${locale}/manual` },
        ...(includeAPI
          ? [{ key: 'api', label: 'API', to: `/${locale}/api` }]
          : []),
      ]}
      pageKind={pageKind}
      metadata={{canonical: `https://example.test/${locale}/manual`, alternate: language => `https://example.test/${language}/manual`}}
      languages={{options: locales, href: (language, search, hash) =>
        `/${language}/manual${search}${hash}`,
      }}
      search={async () => []}
      errorFallback={() => <p>Unable to load</p>}
    >
      <Outlet />
    </SiteShell>
  );
}

function renderSite({
  failStorageRead = false,
  initialEntry = '/en/manual?tab=read#intro',
  includeAPI = true,
  includeSearchHistory = true,
  messageOverrides = {},
}: {
  failStorageRead?: boolean;
  initialEntry?: string;
  includeAPI?: boolean;
  includeSearchHistory?: boolean;
  messageOverrides?: Partial<SiteShellMessages>;
} = {}) {
  const values = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => {
      if (failStorageRead) {
        throw new Error('Storage blocked');
      }

      return values.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
  };
  const media = {
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media),
  );
  vi.stubGlobal('scrollTo', vi.fn());

  render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/:locale"
            element={
              <RoutedSiteShell
                messageOverrides={messageOverrides}
                pageKind="other"
                includeAPI={includeAPI}
                includeSearchHistory={includeSearchHistory}
              />
            }
          />
          <Route
            path="/:locale/manual"
            element={
              <RoutedSiteShell
                messageOverrides={messageOverrides}
                includeAPI={includeAPI}
                includeSearchHistory={includeSearchHistory}
              />
            }
          >
            <Route index element={<CurrentLocation />} />
            <Route path=":slug" element={<RoutedManualPage />} />
          </Route>
          <Route
            path="/:locale/api"
            element={
              <RoutedSiteShell
                messageOverrides={messageOverrides}
                pageKind="api"
                includeAPI={includeAPI}
                includeSearchHistory={includeSearchHistory}
              />
            }
          >
            <Route index element={<CurrentLocation />} />
          </Route>
        </Routes>
      </MemoryRouter>,
  );

  return { storage, values };
}

let showModal: ReturnType<typeof vi.fn>;
let closeDialog: ReturnType<typeof vi.fn>;
let originalShowModal: PropertyDescriptor | undefined;
let originalCloseDialog: PropertyDescriptor | undefined;

beforeEach(() => {
  originalShowModal = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    'showModal',
  );
  originalCloseDialog = Object.getOwnPropertyDescriptor(
    HTMLDialogElement.prototype,
    'close',
  );
  showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  closeDialog = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: showModal,
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: closeDialog,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalShowModal === undefined) {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  } else {
    Object.defineProperty(
      HTMLDialogElement.prototype,
      'showModal',
      originalShowModal,
    );
  }
  if (originalCloseDialog === undefined) {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  } else {
    Object.defineProperty(
      HTMLDialogElement.prototype,
      'close',
      originalCloseDialog,
    );
  }
});

describe('SiteShell preferences', () => {
  it.each([
    { path: '/en/api', category: 'API' },
    { path: '/en/manual', category: 'Manual' },
    { path: '/en', category: 'All' },
  ])('selects the current section on every search opening from $path', async ({ path, category }) => {
    renderSite({ initialEntry: path });
    const trigger = document.querySelector<HTMLButtonElement>('.docs-sidebar-search-trigger') ?? screen.getByRole('button', { name: 'Search' });

    fireEvent.click(trigger);
    await screen.findByRole('searchbox');
    const navigation = () => screen.getByRole('navigation', { name: 'Search categories' });

    expect(within(navigation()).getByRole('button', { name: category }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(navigation()).getByRole('button', { name: category === 'API' ? 'Manual' : 'API' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await screen.findByRole('searchbox');
    expect(within(navigation()).getByRole('button', { name: category }).getAttribute('aria-pressed')).toBe('true');
  });

  it('selects a custom page category and searches external results independently', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal('scrollTo', vi.fn());
    render(
      <SiteShell locale="en" brand={{ label: 'Example', mark: '/logo.svg' }} menu={[]} pageKind="document"
        searchCategory="examples" searchCategories={[{ key: 'examples', label: 'Examples', icon: 'gamepad' }, { key: 'videos', label: 'Videos', icon: 'video' }]}
        search={async () => [
          { category: 'examples', name: 'Example scene', summary: '', keywords: '', sourceLocale: 'en', url: '/en/playground/?sample=scene' },
          { category: 'videos', name: 'Example video', summary: '', keywords: '', sourceLocale: 'en', url: 'https://video.example/watch' },
        ]}>
        <p>Custom page</p>
      </SiteShell>,
    );
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Example' } });
    expect((await screen.findByRole('link', { name: /Example scene/ })).getAttribute('href')).toBe('/en/playground/?sample=scene');
    expect(screen.queryByRole('link', { name: /Example video/ })).toBeNull();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Search categories' })).getByRole('button', { name: /Videos/ }));
    const video = screen.getByRole('link', { name: /Example video/ });

    expect(video.getAttribute('target')).toBe('_blank');
    expect(video.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.queryByRole('link', { name: /Example scene/ })).toBeNull();
  });

  it.each(['en', 'zh-CN'])('uses configured shell labels for %s', locale => {
    renderSite({
      initialEntry: `/${locale}/manual`,
      messageOverrides: {
        home: 'Custom home',
        searchShort: 'Custom search',
        switchPage: 'Custom switcher',
      },
    });

    expect(screen.getByRole('button', { name: 'Custom search' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Custom switcher' }));
    expect(screen.getByRole('menuitem', { name: 'Custom home' })).toBeDefined();
  });

  it('renders the shared left brand and responsive search for API pages', async () => {
    renderSite({ initialEntry: '/en/api' });

    expect(await screen.findByText('/en/api')).toBeDefined();
    const sidebarHead = document.querySelector('.api-shell .docs-sidebar-head');

    expect(sidebarHead).not.toBeNull();
    expect(
      sidebarHead?.querySelector('.docs-page-switcher-current')?.textContent,
    ).toBe('API');
    expect(
      sidebarHead
        ?.querySelector('.docs-page-switcher-current')
        ?.getAttribute('href'),
    ).toBe('/en/api');
    expect(
      sidebarHead?.querySelector('.docs-sidebar-search-trigger'),
    ).not.toBeNull();
    const sidebarSearchShortcut =
      sidebarHead?.querySelector('kbd')?.textContent;
    const headerSearch = document.querySelector(
      '.api-shell .docs-header-tools .docs-mobile-search',
    );
    const expectedShortcut = /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
      ? '⌘ K'
      : 'Ctrl K';

    expect(sidebarSearchShortcut).toBe(expectedShortcut);
    expect(headerSearch?.querySelector('kbd')?.textContent).toBe(
      sidebarSearchShortcut,
    );
    expect(
      document.querySelector('.api-shell .docs-site-header .search-trigger'),
    ).toBeNull();
  });

  it('switches document sections from the sidebar crumb menu', async () => {
    renderSite({ initialEntry: '/en/manual/first' });

    const switcher = screen.getByRole('button', { name: 'Switch page' });

    fireEvent.click(switcher);

    const menu = screen.getByRole('menu', { name: 'Switch page' });

    expect(menu.classList.contains('docs-dropdown-menu')).toBe(true);
    expect(within(menu).getByRole('menuitem', { name: 'Home' }).getAttribute('href')).toBe('/en');
    expect(document.querySelector('.docs-sidebar-logo')?.getAttribute('href')).toBe('/en');
    expect(
      within(menu).getByRole('menuitem', { name: 'Manual' }),
    ).not.toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'API' }));

    await waitFor(() => {
      expect(screen.getByText('/en/api')).toBeDefined();
    });
  });

  it('omits the API item from the page switcher when API navigation is disabled', () => {
    renderSite({ initialEntry: '/en/manual/first', includeAPI: false });
    fireEvent.click(screen.getByRole('button', { name: 'Switch page' }));

    const menu = screen.getByRole('menu', { name: 'Switch page' });

    expect(within(menu).getByRole('menuitem', { name: 'Home' }).getAttribute('href')).toBe('/en');
    expect(document.querySelector('.docs-sidebar-logo')?.getAttribute('href')).toBe('/en');
    expect(
      within(menu).getByRole('menuitem', { name: 'Manual' }),
    ).not.toBeNull();
    expect(within(menu).queryByRole('menuitem', { name: 'API' })).toBeNull();
  });

  it.each([
    { includeAPI: false, label: 'Search manuals', category: 'Manual', hiddenTerm: 'APIOnlySymbol' },
    { includeAPI: true, label: commonMessages.en.apiSearchPlaceholder, category: 'API', hiddenTerm: 'ManualGuide' },
  ])('limits search to the enabled category ($category)', async ({ includeAPI, label, category, hiddenTerm }) => {
    render(
      <SearchPanel
        locale="en"
        brandLabel="Example Docs"
        brandMarkURL="/brand.svg"
        historyKey="example:search:en"
        messages={messages}
        categories={[{ key: includeAPI ? 'api' : 'manual', label: category }]}
        loadItems={async () =>
          [
            {
              category: 'api',
              name: 'APIOnlySymbol',
              summary: 'API-only result',
              keywords: 'APIOnlySymbol',
              sourceLocale: 'en',
              url: '/en/api/example/current/APIOnlySymbol',
            },
            {
              category: 'manual',
              name: 'ManualGuide',
              summary: 'Manual result',
              keywords: 'ManualGuide',
              sourceLocale: 'en',
              url: '/en/manual/guide',
            },
          ] satisfies SearchResult[]
        }

        close={() => undefined}
      />,
    );

    const searchInput = screen.getByRole('searchbox', { name: label });

    expect(searchInput.getAttribute('placeholder')).toBe(label);
    expect(within(screen.getByRole('navigation', { name: 'Search categories' })).getByRole('button', { name: category })).toBeDefined();
    fireEvent.change(searchInput, { target: { value: hiddenTerm } });

    expect(await screen.findByText('No results')).toBeDefined();
  });

  it('filters search results by category without losing matches to the global result limit', async () => {
    const searchItems: SearchResult[] = [
      ...Array.from({ length: 45 }, (_, index) => ({
        category: 'manual' as const,
        name: `Example manual ${index}`,
        summary: '', keywords: '', sourceLocale: 'en', url: `/en/manual/${index}`,
      })),
      { category: 'api', name: 'Example API', summary: '', keywords: '', sourceLocale: 'en', url: '/en/api/example' },
    ];

    render(
      <MemoryRouter>
        <SearchPanel locale="en" brandLabel="Example" brandMarkURL="/brand.svg" historyKey="test:search"
          categories={[{ key: 'manual', label: 'Manual' }, { key: 'api', label: 'API' }]}
          messages={messages} loadItems={async () => searchItems} close={() => undefined} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Example' } });
    expect(await screen.findByRole('link', { name: /Example API/ })).toBeDefined();
    const categories = screen.getByRole('navigation', { name: 'Search categories' });

    expect(within(categories).getByRole('button', { name: /Manual 45/ })).toBeDefined();
    fireEvent.click(within(categories).getByRole('button', { name: /API/ }));
    expect(screen.getByRole('link', { name: /Example API/ })).toBeDefined();
    expect(screen.queryByRole('link', { name: /Example manual 0/ })).toBeNull();
    expect(within(categories).getByRole('button', { name: /API/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(categories).getByRole('button', { name: /Manual/ }));
    expect(screen.getByRole('link', { name: /Example manual 0/ })).toBeDefined();
    expect(screen.queryByRole('link', { name: /Example API/ })).toBeNull();
    fireEvent.click(within(categories).getByRole('button', { name: /All/ }));
    expect(screen.getByRole('link', { name: /Example API/ })).toBeDefined();
  });

  it('navigates from the crumb label without opening the page menu', async () => {
    renderSite({ initialEntry: '/en/manual/first' });

    fireEvent.click(screen.getByRole('link', { name: 'Manual' }));

    await waitFor(() => {
      expect(screen.getByText('/en/manual')).toBeDefined();
    });
    expect(screen.queryByRole('menu', { name: 'Switch page' })).toBeNull();
  });

  it('closes the sidebar page menu on Escape and outside pointer', () => {
    renderSite({ initialEntry: '/en/manual/first' });
    const trigger = screen.getByRole('button', { name: 'Switch page' });

    fireEvent.click(trigger);
    expect(screen.getByRole('menu', { name: 'Switch page' })).toBeDefined();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu', { name: 'Switch page' })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu', { name: 'Switch page' })).toBeNull();
  });

  it('tracks the collapsed manual sidebar state on the shell', async () => {
    renderSite({ initialEntry: '/en/manual/first' });
    const shell = document.querySelector('.site-shell');

    expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse directory' }));

    await waitFor(() =>
      expect(shell?.classList.contains('is-sidebar-collapsed')).toBe(true),
    );
  });

  it('renders the current manual title in the document header', async () => {
    renderSite({ initialEntry: '/en/manual/first' });

    expect(
      await screen.findByText('first', { selector: '.docs-shell-title' }),
    ).toBeDefined();
    expect(document.querySelector('.docs-site-header')).not.toBeNull();
    expect(document.querySelector('.manual-shell .site-header')).toBeNull();
    expect(document.querySelector('.manual-reader-title')).toBeNull();
  });

  it('syncs the current manual title to the browser tab', async () => {
    renderSite({ initialEntry: '/en/manual/first' });

    await waitFor(() => expect(document.title).toBe('first | Example Docs'));
  });

  it('includes the brand suffix in API document titles', async () => {
    renderSite({ initialEntry: '/en/api' });

    await waitFor(() => expect(document.title).toBe('API | Example Docs'));
  });

  it('switches the brand mark with the resolved theme', async () => {
    renderSite();

    const logo = document.querySelector<HTMLImageElement>(
      '.docs-sidebar-logo .site-brand-mark',
    );

    expect(logo?.getAttribute('src')).toBe('/brand/artis-mark-light.svg');
    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));

    await waitFor(() =>
      expect(logo?.getAttribute('src')).toBe('/brand/artis-mark-dark.svg'),
    );

    fireEvent.click(document.querySelector('.docs-sidebar-search-nav button')!);

    await waitFor(() =>
      expect(
        document
          .querySelector<HTMLImageElement>('.search-panel-heading > img')
          ?.getAttribute('src'),
      ).toBe('/brand/artis-mark-dark.svg'),
    );
  });

  it('keeps the original product logo on the home site brand', async () => {
    renderSite({ initialEntry: '/en' });

    const logo = document.querySelector<HTMLImageElement>(
      '.site-brand .site-brand-mark',
    );

    expect(logo?.getAttribute('src')).toBe('/artis-logo.svg');
    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));

    await waitFor(() =>
      expect(logo?.getAttribute('src')).toBe('/artis-logo-dark.svg'),
    );
  });

  it('shows a visible notice when preference storage is blocked', () => {
    renderSite({ failStorageRead: true });

    expect(
      screen.getByText('Storage error', { selector: '.site-storage-notice' })
        .textContent,
    ).toBe('Storage error');
    expect(document.querySelector('.site-footer')).toBeNull();
  });

  it('preserves query and hash when switching language', async () => {
    const { storage } = renderSite();

    fireEvent.click(screen.getByRole('button', { name: 'Language' }));
    expect(
      screen
        .getByRole('listbox', { name: 'Language' })
        .classList.contains('docs-dropdown-menu'),
    ).toBe(true);
    expect(
      document.querySelector('.language-select')?.classList.contains('is-open'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('option', { name: '简体中文' }));

    await waitFor(() => {
      expect(screen.getByText('/zh-CN/manual?tab=read#intro')).toBeDefined();
    });
    expect(
      document.querySelector('.language-select')?.classList.contains('is-open'),
    ).toBe(false);
    expect(storage.setItem).toHaveBeenCalledWith(
      'example:docs:locale',
      'zh-CN',
    );
  });

  it('persists theme selection in the consumer namespace', async () => {
    const { values } = renderSite();

    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));

    await waitFor(() =>
      expect(document.querySelector<HTMLElement>('.docs-root')?.dataset['theme']).toBe('dark'),
    );
    expect(values.get('example:docs:theme')).toBe('dark');
  });

  it('preserves the manual sidebar DOM and scroll position across navigation', async () => {
    renderSite({ initialEntry: '/en/manual/first' });
    const sidebar = document.querySelector<HTMLElement>('.manual-sidebar');

    expect(sidebar).not.toBeNull();
    Object.defineProperty(sidebar, 'scrollTop', {
      configurable: true,
      value: 120,
      writable: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    await waitFor(() =>
      expect(
        screen.getByText('second', { selector: '.manual-sidebar span' }),
      ).toBeDefined(),
    );
    expect(document.querySelector('.manual-sidebar')).toBe(sidebar);
    expect(sidebar?.scrollTop).toBe(120);
  });

  it('opens search with the keyboard shortcut and closes from the panel', async () => {
    const { storage } = renderSite();

    fireEvent.keyDown(window, { key: 'K', ctrlKey: true });

    expect(await screen.findByRole('dialog', { name: 'Search' })).toBeDefined();
    expect(storage.getItem).toHaveBeenCalledWith('example:docs:search:en');
    expect(showModal).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull(),
    );
  });

  it('retains the search query when the panel closes until it is cleared', async () => {
    renderSite();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('searchbox');

    fireEvent.change(input, { target: { value: 'scene' } });
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Search categories' })).getByRole('button', { name: /API/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('scene');
    expect(within(screen.getByRole('navigation', { name: 'Search categories' })).getByRole('button', { name: /Manual/ }).getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByText('No results')).toBeDefined();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('');
  });

  it('uses the default locale-scoped search history key', async () => {
    const { storage } = renderSite({ includeSearchHistory: false });

    fireEvent.keyDown(window, { key: 'K', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Search' })).toBeDefined();
    expect(storage.getItem).toHaveBeenCalledWith(
      'search-history:en',
    );
  });

  it('shows the platform shortcut consistently for narrow and sidebar search', async () => {
    renderSite({ initialEntry: '/en/manual/first' });

    const expectedShortcut = /Mac|iPhone|iPad|iPod/u.test(navigator.platform)
      ? '⌘ K'
      : 'Ctrl K';

    expect(
      document.querySelector('.docs-sidebar-search-trigger kbd')?.textContent,
    ).toBe(expectedShortcut);
    expect(
      document.querySelector('.docs-header-tools .docs-mobile-search kbd')
        ?.textContent,
    ).toBe(expectedShortcut);
    expect(
      document.querySelector('.docs-site-header .search-trigger'),
    ).toBeNull();
    fireEvent.keyDown(window, { key: 'j', metaKey: true });

    expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull();
    fireEvent.keyDown(window, { key: 'k', metaKey: true });

    expect(await screen.findByRole('dialog', { name: 'Search' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Search' })).toBeNull(),
    );
  });

  it('shows Command-K on Apple platforms', () => {
    const originalPlatform = Object.getOwnPropertyDescriptor(
      navigator,
      'platform',
    );

    try {
      Object.defineProperty(navigator, 'platform', {
        configurable: true,
        value: 'MacIntel',
      });
      renderSite({ initialEntry: '/en/manual/first' });

      expect(
        document.querySelector('.docs-sidebar-search-trigger kbd')?.textContent,
      ).toBe('⌘ K');
      expect(
        document.querySelector('.docs-header-tools .docs-mobile-search kbd')
          ?.textContent,
      ).toBe('⌘ K');
    } finally {
      if (originalPlatform === undefined) {
        Reflect.deleteProperty(navigator, 'platform');
      } else {
        Object.defineProperty(navigator, 'platform', originalPlatform);
      }
    }
  });
});

it('restores LTR and preserves the route when switching from Arabic to English', async () => {
  renderSite({ initialEntry: '/ar/manual?tab=read#intro' });
  await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('option', { name: 'English' }));
  await waitFor(() => expect(document.documentElement.dir).toBe('ltr'));
  expect(document.documentElement.lang).toBe('en');
  expect(screen.getByText('/en/manual?tab=read#intro')).toBeDefined();
});
