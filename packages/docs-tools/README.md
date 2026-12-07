# @galacean/docs-tools

[简体中文](README-zh_CN.md)

CLI for generating TypeDoc API data, syncing local or Yuque manuals, building package README data, and producing search indexes and static routes. Requires Node.js 24+.

Use [@galacean/docs-site](../docs-site/README.md) to render the generated data. This package generates local artifacts; publication and frontend deployment belong to the consuming project.

## Install and configure

Install and run commands from the documentation repository root:

```sh
pnpm add -D @galacean/docs-tools
```

Create `site/docs.config.json`. TypeScript and JavaScript config files are also supported.

```json
{
  "siteName": "Example Docs",
  "sourceLocale": "en",
  "locales": ["en", "zh-CN"],
  "pages": [{ "slug": null }],
  "api": {
    "dataDirectory": "site/public/data/api",
    "repository": "https://github.com/example/project.git",
    "versions": ["1.3.0"],
    "packages": [{
      "key": "engine",
      "name": "@example/engine",
      "directory": "packages/engine",
      "tsconfig": "tsconfig.json",
      "entries": [{ "key": "root", "source": "src/index.ts", "types": "dist/index.d.ts" }],
      "readme": { "files": { "en": "README.md", "zh-CN": "README.zh-CN.md" } }
    }]
  },
  "manual": {
    "dataDirectory": "site/public/data/manual",
    "collections": [{
      "key": "guides",
      "source": { "type": "local", "directory": "site/manual", "locale": "en" }
    }]
  }
}
```

Replace the example repository, versions, and package paths with your project's values. API versions must be existing Git tags in strict SemVer form, such as `1.3.0`. Prepare the local manual source described below before running `manual sync`.

### Configuration and paths

| Setting | Meaning |
| --- | --- |
| `sourceLocale` / `locales` | Required API source language and enabled languages; `locales` must include `sourceLocale`. |
| `api` / `manual` | Configure the documentation sections you need. |
| `siteName` | Required for static route generation. |
| `pages` | Serializable custom-page declarations. Declare `{ "slug": null }` to generate a standalone homepage. |
| `distDirectory` | Frontend output directory, default `site/dist`. |
| `translationDirectory` | Translation tasks and persistent archives, default `tmp/docs-tools`. |
| `dataBaseUrls` | Optional `production` and `development` URL prefixes before `data/`. The application selects which prefix to use. |

Config paths, data directories, package directories, manual source directories, and search sources are relative to the repository root. A package's `tsconfig`, entry `source`/`types`, and README files are relative to its `directory`. Filesystem paths must stay inside the repository.

Keep `locales`, `routePaths`, and page declarations consistent with the browser configuration passed to `DocsSite`. Filesystem output directories and published URL prefixes are separate settings. Full field definitions are in [config types](src/config/types.ts).

## Build workflow

Place `--config <path>` immediately after the command, before other arguments. For the example above:

```sh
pnpm exec galacean-docs api generate --config site/docs.config.json
pnpm exec galacean-docs manual sync --config site/docs.config.json
pnpm exec galacean-docs package-readmes build --config site/docs.config.json
pnpm exec galacean-docs search build --config site/docs.config.json

# Run the project's frontend build, producing site/dist/index.html.
pnpm exec galacean-docs routes build --config site/docs.config.json
```

Generate enabled content before search indexes, then build the frontend before static routes. Omit content commands for sections the project does not use. The frontend build must publish the generated `data/` directory alongside its assets, or the application must point to its published data prefix.

## Content sources

### API and package READMEs

`api generate` builds every configured package for the latest configured SemVer version by default. Use `--version <tag>` to select a historical version and `--force` to rebuild it.

Package directories that do not yet exist in a historical tag are skipped and recorded as unavailable in its snapshot. Existing versions are retained, and generation, translation extraction, and locale synchronization reuse this record. An existing directory without a `package.json`, a package name or version mismatch, or an installation or compilation failure still causes an error. Generation also fails if no configured package exists in the tag.

```sh
pnpm exec galacean-docs api generate --config site/docs.config.json --version 1.3.0 --force
```

Packages inherit `api.repository`, `api.versions`, and the project `sourceLocale`. For a package in a separate repository, add a `source` override:

```json
{
  "key": "components",
  "name": "@example/components",
  "source": {
    "repository": "https://github.com/example/components.git",
    "versions": ["1.3.0"],
    "sourceLocale": "zh-CN"
  },
  "directory": ".",
  "tsconfig": "tsconfig.bundle.json",
  "entries": [{ "key": "root", "source": "components/index.ts", "types": "index.d.ts" }]
}
```

`source.repository` and `source.versions` are required together; `sourceLocale` and `sourceLinkTemplate` are optional. `directory: "."` selects the source repository root. Entry and declaration paths must match that repository’s TypeScript build. Matching sources build together, and all sources publish to one manifest only after every selected build succeeds. Each source keeps its own latest version, commit, source language, and translation archives. `--version` selects sources declaring that tag; positional package keys must include every package sharing the selected source. Default repository/version fields may be omitted when every package declares a source. GitHub source and README asset links use the package repository; other hosts can supply `sourceLinkTemplate`.

Every manifest version, including `current`, must contain its repository `source`. Regenerate API data that lacks this metadata. Translation task hashes always include the effective repository, for both single and multiple sources; re-extract tasks created with the previous hash format before applying translations.

The inventory contains public exports whose declarations belong to the configured package. Local aliases and namespace exports are retained. Dependency re-exports are documented by their owning package instead of being duplicated in navigation, search, and routes. Cross-package references resolve by symbol identity to the owning source declaration; ambiguous names are not guessed.

Set `api.typedocOptions.excludeNotDocumented` to `false` to retain uncommented public APIs independently of ownership rules. Forced rebuilds update version reference files while preserving immutable content-addressed snapshots.

`package-readmes build` uses explicit `api.packages[].readme.files` mappings. A README's `readme.sourceLocale` defaults to the project `sourceLocale`; filenames may use any convention, including underscores.

### Local manuals

A local collection reads `navigation.json` and `<locale>/<slug>.md` from its source directory:

```text
site/manual/
├── navigation.json
└── en/
    └── getting-started.md
```

Minimal `navigation.json`:

```json
[
  {
    "slug": "getting-started",
    "title": { "en": "Getting started" },
    "group": { "en": "Guides" }
  }
]
```

Add maintained translations under their locale directories and localized `title`/`group` values as needed. Missing translations use a verified archive or marked source fallback; placeholder files are unnecessary.

Each collection can declare `section`, such as `{ "en": "Developer documentation", "zh-CN": "开发文档" }`, with a non-empty label for every enabled locale. It adds a non-clickable, non-collapsible sidebar heading without adding a menu level or changing source groups, routes, or translation identities. Collections retain configuration order; adjacent collections with the same section share one heading. Document-level `group` defines collapsible menu paths.

### Yuque manuals

Yuque collections support an entire repository (`source.mode: 'repo'`) or explicit documents (`source.mode: 'documents'`). Configure `baseURL`, `tokenEnv`, `locale`, and either `namespace` or `documents` according to the [source types](src/config/types.ts).

`tokenEnv` is the name of the environment variable holding the token. `manual sync` fetches the configured content and prepares local manual data for rendering and translation.

## Search indexes

`search build` combines manuals, API symbols, and package READMEs. Add project-specific JSON `SearchRecord[]` files through `search.sources`, with custom categories in `search.categories`:

```json
{
  "pages": [{ "slug": "examples", "title": { "en": "Examples", "zh-CN": "示例" } }],
  "search": {
    "categories": [{
      "key": "examples",
      "title": { "en": "Examples", "zh-CN": "示例" },
      "page": "examples"
    }],
    "sources": ["site/search/examples.json"]
  }
}
```

Merge these fields into the project config and declare the same categories and pages in the runtime. Category declarations use `{ key, title, icon?, page? }`; keys must be unique and cannot be `all`, `manual`, or `api`.

Keep business-specific extraction in a site adapter. The shared builder validates records, filters by target locale, generates pinyin using `sourceLocale`, and writes the complete indexes. Supply one record per destination locale and retain the actual `sourceLocale` when reusing untranslated content. Missing or invalid sources fail the build.

Records support documentation targets, page targets with optional query/anchor values, and HTTP(S) external targets; see [SearchRecord](../docs-site/src/search/source.ts). Page targets must reference declared internal `pages`. `routes build` checks their static entries, ignoring query parameters and anchors. External targets need no static entry. Embedded applications resolve targets with their own link functions.

## Routes and deployment

Use `routePaths` to customize standalone section paths:

```json
{
  "routePaths": {
    "home": "/help/:locale/",
    "manual": "/help/:locale/guides/",
    "api": "/reference/:locale/"
  }
}
```

Patterns start and end with `/` and contain exactly one `:locale` segment. Share them with the runtime so static pages, sitemap entries, and language alternates agree with browser routes. Search indexes store targets rather than deployment URLs.

`routes build` requires `siteName` and reads `index.html` from `distDirectory`. A separate homepage is generated only when `pages` explicitly declares `{ "slug": null }`; manual-only or API-only integrations do not require one.

| Environment variable | Purpose |
| --- | --- |
| `SITE_BASE_PATH` | Deployment mount path, default `/`; keep it aligned with runtime `baseURL` and frontend asset paths. |
| `VITE_SITE_ORIGIN` | Public origin used for absolute canonical URLs and sitemap generation. |

## Translation workflow

### Languages and selection

`locales` enables the project's languages. The runtime includes 14 UI languages and supports additional definitions and dictionaries through `i18n`; see [runtime language configuration](../docs-site/README.md#languages-and-messages). Duplicate normalized IDs and conflicting locale-map keys are rejected.

API source language comes from `sourceLocale`, manuals use each collection's `source.locale`, and READMEs use `readme.sourceLocale` with a project-level fallback. `all` means configured languages and excludes each document's actual source language from its targets.

Install or verify the bundled agent skills:

```sh
pnpm exec galacean-docs skills sync
pnpm exec galacean-docs skills sync --check
```

The [API translation skill](skills/api-documentation-translation/SKILL.md) and [manual/README translation skill](skills/manual-documentation-translation/SKILL.md) describe result formats and validation. They offer source and multiple/all target selection when a request omits them, and use explicit choices directly.

### Extract, translate, apply

```sh
pnpm exec galacean-docs api locales sync --config site/docs.config.json
pnpm exec galacean-docs api extract --config site/docs.config.json --source-locale en --target-locales all --dry-run
pnpm exec galacean-docs manual extract --config site/docs.config.json --source-locale all --target-locales all --dry-run
pnpm exec galacean-docs package-readmes extract --config site/docs.config.json --target-locales all --dry-run
```

`--dry-run` previews tasks without creating files. Run extraction again without it to create tasks, translate their fields, and save result files beside them.

- `api extract` defaults to the latest configured version; use `--version` for a historical one.
- `--target-locales` accepts a comma-separated list or `all`. `--locale` is a single-target alias and cannot be combined with it.
- `--packages` restricts API/README extraction; `--collections` and `--pages` restrict manual extraction.
- `api locales sync` adds language reference files from verified existing models without rebuilding source tags. Corrupt models remain errors.

Apply with the matching command, replacing the example task/result paths:

```sh
pnpm exec galacean-docs api apply --config site/docs.config.json path/to/task.json path/to/result.json
pnpm exec galacean-docs manual apply --config site/docs.config.json path/to/task.json path/to/result.json
pnpm exec galacean-docs package-readmes apply --config site/docs.config.json path/to/task.json path/to/result.json
```

Each apply command accepts one or more task/result pairs. API results contain `locale`, `version`, `sourceHash`, and `translations`. Merge task `reusableTranslations` with newly translated fields to form a complete result: reuse is verified against recorded per-field source fingerprints, not just stable field keys.

Manual/README results contain `locale`, `sourceHash`, translated `content`, `title`, and `group`. The tool validates protected Markdown syntax, HTML element trees and attributes, code, placeholders, and internal heading links. Maintained target files take precedence and must be edited directly; archive apply does not overwrite them. Legacy archives without matching source metadata remain available for review and are not considered current automatically.

After apply, regenerate the affected content, search indexes, frontend, and static routes in build order. Check coverage with:

```sh
pnpm exec galacean-docs translations status --config site/docs.config.json
pnpm exec galacean-docs translations check --config site/docs.config.json --require-complete
```

The strict check fails when required translations remain incomplete. Translation services are not invoked automatically.

### Tasks and persistent archives

All paths below are relative to `translationDirectory` (default `tmp/docs-tools`):

| Directory | Contents |
| --- | --- |
| `api-translation/`, `manual-translation/`, `package-readmes-translation/` | Disposable task and result files. |
| `translation-cache/api/` | Persistent API translation archives. |
| `translation-cache/manual/`, `translation-cache/package-readmes/` | Persistent translated bodies and commit metadata. |

Preserve `translation-cache` when cleaning generated data, and restore/save it in ephemeral CI workspaces.

## Command reference

Run `pnpm exec galacean-docs --help` for argument syntax. Commands requiring config take `--config <path>` before other arguments.

| Command | Purpose |
| --- | --- |
| `api generate` | Generate API data; supports `--version`, `--force`, and positional package keys. |
| `api status` | Inspect generation and translation archive status; optional `--version`. |
| `api locales sync` | Add locale reference files from existing models; optional `--version`. |
| `api extract` / `api apply` | Extract API translation tasks and apply results. |
| `api translations migrate` | Import complete translations from existing snapshots; optional `--version`. |
| `api snapshots clean` | Remove unreferenced API snapshots. |
| `manual sync` | Sync local or Yuque collections. |
| `manual extract` / `manual apply` | Extract manual translation tasks and apply results. |
| `manual translations migrate` | Import legacy translations using `<collection> <locale> <legacy-dir>` triples. |
| `package-readmes build` | Generate localized package README data. |
| `package-readmes extract` / `package-readmes apply` | Extract README translation tasks and apply results. |
| `search build` | Build all locale-specific search indexes. |
| `routes build` | Generate and validate static routes after the frontend build. |
| `translations status` / `translations check` | Inspect coverage; `check --require-complete` enforces complete translation. |
| `skills sync` | Install bundled translation skills; `--check` verifies them. |

## Development

Run from the tooling repository root:

```sh
pnpm --filter @galacean/docs-tools test --run
pnpm --filter @galacean/docs-tools check:ts
```
