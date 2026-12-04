# @galacean/release-tools

[简体中文](README-zh_CN.md)

Release automation utilities for Galacean repositories. The package provides two executables: `print-changelog` and `update-version`.

## Requirements and installation

Use Node.js >=24.0.0.

```sh
pnpm add -D @galacean/release-tools
```

## Print a changelog

Run from the target repository or pass its path:

```sh
pnpm exec print-changelog
pnpm exec print-changelog -- /path/to/repository
pnpm exec print-changelog -- --body /path/to/repository
pnpm exec print-changelog -- -b /path/to/repository
pnpm exec print-changelog -- -p socks5://xxx /path/to/repository
pnpm exec print-changelog -- -r owner/repository -B main /path/to/repository
```

The command prompts for a starting tag, compares commits through the configured base branch, and prints linked pull requests with conventional titles. By default, PR bodies are omitted; pass `-b` or `--body` to print the body after excluding auto-generated comments. GitHub requests connect directly by default; pass `-p` or `--proxy-url` to use a SOCKS proxy. The GitHub repository is inferred from the target's `origin` remote unless `-r` or `--repository` is passed. The base branch defaults to `main` and can be changed with `-B` or `--base-branch`. The target repository defaults to the current directory and can be passed as a positional path.

## Update package versions

```sh
pnpm exec update-version -- --dry-run /path/to/repository
pnpm exec update-version -- /path/to/repository
```

The dry run lists workspace packages that have a version and are not private. Without `--dry-run`, the command prompts for packages and a new version, then updates the selected `package.json` files. The target defaults to the current directory and can be set with a positional path.
