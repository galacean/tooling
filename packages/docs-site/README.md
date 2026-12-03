# @galacean/docs-site

[简体中文](README-zh_CN.md)

React runtime for multilingual API and manual documentation sites, with search, themes, and language switching. Use `DocsSite` for a standalone site, or embed `Manual`, `API`, and `SiteShell` in an existing application.

Generate the data with [@galacean/docs-tools](../docs-tools/README.md). The CLI owns content generation; this package owns browser rendering, navigation, and presentation.

## Install

Requires React 19. Install the runtime and its peer dependencies:

```sh
pnpm add @galacean/docs-site react react-dom react-markdown remark-gfm highlight.js
```

Import `@galacean/docs-site/index.css` once at the application entry.

## Quick start

```tsx
import { DocsSite, createMessageCatalog } from '@galacean/docs-site';
import type { DocsSiteOptions } from '@galacean/docs-site';
import '@galacean/docs-site/index.css';

const { locales, messages } = createMessageCatalog(['en', 'zh-CN']);
type Locale = (typeof locales)[number];

const config: DocsSiteOptions<Locale> = {
  baseURL: '/docs/',
  locales,
  defaultLocale: 'en',
  brandLabel: 'Project',
  brandMarkURLs: { light: '/logo.svg', dark: '/logo-dark.svg' },
  messages,
  manual: true,
};

export default function App() {
  return (
    <DocsSite
      config={config}
      pages={[{ slug: null, render: locale => <h1>{messages(locale).home}</h1> }]}
    />
  );
}
```

`DocsSite` creates its own `BrowserRouter`; mount it outside another router. React Router loads when `DocsSite` mounts. Use `DocsLink` for internal links in custom site pages.

The example enables manuals at `/docs/:locale/manual/` and loads their generated data from `/docs/data/manual/`. Generate and publish the data before opening manual pages, and supply the logo assets referenced in the config.

## Standalone site configuration

Pass browser options explicitly to `DocsSite`; generation settings belong to the CLI's `docs.config` file. Keep `locales`, `routePaths`, and page declarations consistent across both configurations.

| Option | Purpose |
| --- | --- |
| `baseURL` | Router mount path, such as `/docs/`. |
| `dataBaseURL` | Published prefix before `data/`; defaults to `baseURL`. Select a local or CDN prefix in the application and publish generated data there. |
| `manual` | `true` loads `data/manual/`, `false` disables manuals, and `{ dataURL }` overrides the manual data directory. |
| `api` | Supply `DocsSiteAPIOptions<Locale>` to enable API pages. |
| `routePaths` | Section patterns, defaulting to `/:locale/`, `/:locale/manual/`, and `/:locale/api/`, relative to `baseURL`. |
| `getSearchDataURL` | Override the default search index URL, `<dataBaseURL>data/search/<locale>.json`. |
| `localeLabels` | Override language-menu labels. |

API options provide `sourceLinkTemplate`, `rawAssetURLTemplate`, and `packageReadmes` mappings. See the [configuration types](src/config/types.ts) for the complete runtime contract and the [CLI README](../docs-tools/README.md) for generation and deployment paths.

### Custom pages and layouts

Use `slug: null` for the homepage. Named pages need a `slug`, a `title` for every enabled locale, and a `render(locale)` function. `bindDocsSitePages` binds serializable declarations to renderers: use `/` for the homepage and each named page's slug for its renderer. The homepage also accepts `home` when no page has that slug.

| Page option | Behavior |
| --- | --- |
| `icon` | Leading icon in the documentation page switcher. |
| `trailingIcon: 'external'` | Trailing menu icon. |
| `external` | Open the menu destination in a new tab; the page's original route remains accessible. Independent of `trailingIcon`. |
| `layout: 'document'` | Compact documentation header and page switcher for a custom page. |
| `footer: false` | Disable the default footer when a page supplies its own. |

For custom document pages, render `DocsPageLayout` with `title`, `sidebarLabel`, `sidebar`, and children. It supplies a resizable, collapsible sidebar and mobile directory. Compose the sidebar with `DocsSidebarGroup` and `DocsSidebarLink` to match manual navigation.

## Embed in an existing application

The host controls the locale, selection, and URL. Data sources load the generated content, and `href` callbacks map document targets to host routes.

### Manuals

```tsx
import { Manual, createManualSource } from '@galacean/docs-site';
import type { ManualProps } from '@galacean/docs-site';
import '@galacean/docs-site/index.css';

const source = createManualSource({ baseURL: '/published/', locales: ['en', 'zh-CN'] });

const href: ManualProps['href'] = ({ locale, slug, anchor }) => {
  const query = new URLSearchParams({ lang: locale });
  if (slug !== undefined) query.set('doc', slug);
  return '/help?' + query + (anchor ? '#' + encodeURIComponent(anchor) : '');
};

export function Guide({ locale, slug }: { locale: string; slug?: string }) {
  return <Manual source={source} locale={locale} slug={slug} href={href} />;
}
```

This source reads navigation, overview, and chapters from `/published/data/manual/`. Pass `navigation={{ location, navigate }}` to use client-side routing; links otherwise use native browser navigation. `messages` accepts partial common-message overrides.

### API reference

Create a source with `createAPISource({ baseURL, locales, repository? })`, then pass `source`, `locale`, `selection`, and `href` to `API`.

- `selection` contains `packageKey`, `version`, `entryKey`, and an optional raw symbol name. Omit it to list packages.
- `href` receives an API, package, or symbol target, including a member `anchor` when present.
- `onPackageChange` and `onVersionChange` let the host update the selection according to its routing policy.

See the [API props](src/components/api/api-reference.tsx) and [selection type](src/data/api-selection.ts) for details.

### Shared shell

Wrap components in `SiteShell` to share locale, navigation, theme, page titles, and sidebar state through its children. Supply `languages`, `search`, and `metadata` as needed; see [shell props](src/components/site/site-shell.tsx).

The shell's logo follows the menu item with `key: 'home'`, or `/` when that item is absent. Standalone sites and static 404 pages link to the deployment root.

## Search

The CLI generates locale-specific indexes containing document targets. The runtime resolves those targets into application URLs.

For embedded search, pass `createDocsSearch({ baseURL, locales, manual: href })` to `SiteShell`'s `search` prop. Add `api` and `page` link functions for those result types. `resolveSearchItems` also accepts these link functions when using a custom loader.

### Categories

Manual and API categories follow the enabled documentation sections. Declare custom categories in `DocsSiteOptions.search.categories`:

```ts
const categories = [{
  key: 'examples',
  title: { en: 'Examples', 'zh-CN': '示例' },
  page: 'examples',
}] as const;
// Pass as config.search = { categories } and declare an "examples" page.
```

Each category requires a unique key and a title for every enabled locale; `all`, `manual`, and `api` are reserved. `icon` is optional. `page` binds a custom page slug to the category selected when search opens. Home and unbound pages select All. Queries survive closing the panel; every opening, including the keyboard shortcut, selects the category for the current page. Each category has its own count and result limit.

Embedded hosts pass `searchCategories` and `searchCategory` to `SiteShell`. A standalone `SearchPanel` takes explicit `categories: { key, label, icon? }[]`.

### Targets and loading

| `SearchRecord.target` | URL resolution |
| --- | --- |
| Documentation target | `manual` or `api` link function. |
| `{ kind: 'page', locale, slug, query?, anchor? }` | `page` link function; use `searchPageHref(routes, target)` for standalone routes. |
| `{ kind: 'external', locale, url }` | HTTP(S) URL, opened in a new tab. |

Use `useDocsLocation` in custom pages to respond to result navigation, including query changes on an already mounted page. Additional index sources are configured in [docs-tools](../docs-tools/README.md#search-indexes).

Search history appears before the index loads. The panel keeps a stable viewport size and shares pending requests and resolved indexes by loader and locale across openings. Keep `loadItems` (or the shell's `search` callback) stable while its source configuration is unchanged. Failed loads can be retried.

## Languages and messages

Built-in UI locales are `en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `de`, `pt`, `es`, `fr`, `tr`, `ar`, `ru`, `uk`, and `th`. Enable only the project's languages; upgrades do not enable additional languages automatically.

```ts
import { builtInLocales, createMessageCatalog } from '@galacean/docs-site';

const allLanguages = createMessageCatalog(builtInLocales);
const { locales, messages } = createMessageCatalog(['en', 'zh-CN'], {
  en: { projectTitle: 'Project' },
  'zh-CN': { projectTitle: '项目' },
});
```

Use `builtInLocales` for all built-in languages or an explicit list for a subset. Common UI messages, manual introductions, and count labels have built-in defaults; empty product dictionaries are unnecessary. Product-specific keys must cover every enabled locale, and product messages override common messages. Counts use locale-aware plural and number formatting.

Use canonical BCP 47 content IDs and the same `locales` in build and runtime configuration. Explicit README filename mappings can still use underscores. Language helpers and types are exported from the main package entry, which also supports Node; browser APIs are accessed when browser features run.

### Custom languages and content fallback

`i18n.localeDefinitions` supplies language labels, direction, and script. `i18n.commonMessages` overrides common messages or provides complete dictionaries for additional languages. Pass the same `i18n` to `createMessageCatalog(locales, productMessages, i18n)` and `DocsSite`. Use `getCommonMessageIssues(locale, i18n)` to check incomplete dictionaries. Language matching preserves Simplified/Traditional Chinese and regional writing systems.

The shell updates `html.lang` and `html.dir` on navigation. Arabic uses RTL layout; code and signatures retain LTR isolation. Dates, search normalization, and language-menu labels follow the configured locales.

- Manual fallback retains the actual content language and displays a source-language notice.
- API comment text follows the page locale without source-language badges. Type previews and search results also omit those badges; translation metadata remains available to data tools.
- README bodies retain their source language. When coverage metadata is available, fallback-only bodies are excluded from translated-language alternates in static metadata.

Standalone Markdown, HTML, and image-viewer components accept message overrides and use English defaults outside a configured site.

## Styling and code highlighting

`DocsSite` and `SiteShell` accept `appearance`. Set `brandMode: 'mark'` when the logo contains the product name; the brand link retains its accessible name. Without this option, the existing image, label, and dot remain visible.

```ts
appearance: {
  brandMode: 'mark',
  style: {
    '--site-content-width': '1226px',
    '--site-content-gutter': '20px',
    '--site-header-gap': '32px',
    '--site-header-mobile-gap': '12px',
    '--site-brand-mark-width': '210px',
    '--site-brand-mark-height': '80px',
    '--site-brand-mark-mobile-width': '168px',
    '--site-brand-mark-mobile-height': '64px',
    '--site-accent': '#dd3f17',
    '--site-link': '#dd3f17',
    '--site-link-hover': '#b12a07',
  },
}
```

These tokens are applied to the themed root. Share the content width and gutter with custom page containers to align them with the site header. Omitted layout tokens preserve the default header padding, gaps, and logo constraints. `--site-error` supplies a shared error color for light and dark themes. Business page colors and layouts belong to the consuming application.

Use the exported `DocsPortal` for overlays: it mounts within the active documentation root and follows its theme. Standalone overlays receive an isolated `DocsRoot`; consumers do not need to find `.docs-root` themselves.


Page styles are scoped to `.docs-root`. Override CSS custom properties on that element, such as `--site-link` for links and `--site-accent` for focus and selection. Use `.docs-root[data-theme='dark']` for dark-theme overrides.

Markdown and HTML code blocks support TypeScript, JSON, Bash, plain text (`text`, `txt`, `plaintext`), and HTML/XML. Unknown explicit languages render as plain text without warnings. `nohighlight` and `no-highlight` disable highlighting; blocks without a language use automatic detection.

Register additional languages before rendering:

```ts
import hljs from 'highlight.js/lib/core';
import glsl from 'highlight.js/lib/languages/glsl';

hljs.registerLanguage('glsl', glsl);
```

## Development

Run from the tooling repository root:

```sh
pnpm --filter @galacean/docs-site build
pnpm --filter @galacean/docs-site test --run
pnpm --filter @galacean/docs-site check:ts
```
