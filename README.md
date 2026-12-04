# Galacean Tooling

[简体中文](README-zh_CN.md)

Shared development and release tools for Galacean repositories.

| Package | Description |
| --- | --- |
| [@galacean/docs-site](packages/docs-site/README.md) | Shared React runtime for bilingual documentation sites. |
| [@galacean/docs-tools](packages/docs-tools/README.md) | CLI for generating and maintaining documentation data. |
| [@galacean/eslint-config](packages/eslint-config/README.md) | Shared flat ESLint configuration for TypeScript. |
| [@galacean/release-tools](packages/release-tools/README.md) | Changelog and workspace version utilities. |

## Setup

Use Node.js >=24.0.0 and pnpm 10.33.2 for this workspace and its packages.

```sh
corepack enable
pnpm install
pnpm check
```

If Corepack is missing, run `npm install --global corepack` first. Corepack downloads the project's pinned pnpm version on first use.

## Development

Run from the repository root:

| Command | Description |
| --- | --- |
| `pnpm check:ts` | Type-check packages under `packages/` that define `check:ts`. |
| `pnpm lint` | Lint the repository. |
| `pnpm check` | Run both checks. |


## Release Tools

Run from this workspace:

```sh
pnpm print-changelog -- /path/to/repository
pnpm update-version -- /path/to/repository
pnpm update-version -- --dry-run /path/to/repository
```

Or install in another repository:

```sh
pnpm add -D @galacean/release-tools
pnpm exec print-changelog
pnpm exec update-version
```

`print-changelog` generates a changelog from pull requests; `update-version` updates selected, non-private workspace packages with a version field. `--dry-run` only lists eligible packages. No build is required.

The target defaults to the current directory and can be set with a positional path. Changelog options:

| Option | Default |
| --- | --- |
| `-r`, `--repository` | Inferred from the target's `origin` remote (`owner/repository`). |
| `-B`, `--base-branch` | `main` |
| `-p`, `--proxy-url` | Direct connection |
| `-b`, `--body` | Not printed |

## ESLint Config

Shared flat configuration for ESLint 10.2+ and TypeScript. Node.js >=24.0.0 is required:

```sh
pnpm add -D @galacean/eslint-config eslint typescript
```

Configure ESLint:

```js
import galacean from '@galacean/eslint-config';

export default galacean;
```

Optional imports: `@galacean/eslint-config/strict` (type safety), `/tests` (test overrides), and `/browser` (browser compatibility). Keep file scopes, framework rules, and browser polyfills in the consuming project's configuration.
