# @galacean/docs-tools

[English](README.md)

生成 TypeDoc API 数据、同步本地或语雀手册、构建包 README 数据、搜索索引与静态路由的 CLI。要求 Node.js 24+。

生成数据由 [@galacean/docs-site](../docs-site/README-zh_CN.md) 渲染。本包产出本地文件，数据发布和前端部署由接入项目负责。

## 安装与配置

在文档站点仓库根目录安装并执行命令：

```sh
pnpm add -D @galacean/docs-tools
```

创建 `site/docs.config.json`，也支持 TypeScript 和 JavaScript 配置文件。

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

将示例仓库、版本和包路径替换成项目实际值。API 版本须为仓库中已存在的严格 SemVer Git 标签，例如 `1.3.0`。执行 `manual sync` 前，按下文准备本地手册源文件。

### 配置与路径

| 配置项 | 含义 |
| --- | --- |
| `sourceLocale` / `locales` | 必填的 API 源语言和启用语言，`locales` 必须包含 `sourceLocale`。 |
| `api` / `manual` | 按需配置文档区。 |
| `siteName` | 生成静态路由时必填。 |
| `pages` | 可序列化的自定义页面声明；声明 `{ "slug": null }` 后生成独立首页。 |
| `distDirectory` | 前端构建产物目录，默认 `site/dist`。 |
| `translationDirectory` | 翻译任务与持久归档目录，默认 `tmp/docs-tools`。 |
| `dataBaseUrls` | 可选的 `production`、`development` 发布前缀，位于 `data/` 之前，由应用选择使用哪个地址。 |

配置文件、数据目录、包目录、手册来源目录和搜索源路径均相对于仓库根目录；包内的 `tsconfig`、入口 `source`/`types` 和 README 文件相对于包的 `directory`。文件系统路径须位于仓库内部。

`locales`、`routePaths` 和页面声明需与传给 `DocsSite` 的浏览器配置一致。文件系统输出目录与数据发布 URL 分别配置。完整字段见[配置类型](src/config/types.ts)。

## 构建流程

`--config <path>` 紧跟在命令之后，放在其他参数之前。以上述配置为例：

```sh
pnpm exec galacean-docs api generate --config site/docs.config.json
pnpm exec galacean-docs manual sync --config site/docs.config.json
pnpm exec galacean-docs package-readmes build --config site/docs.config.json
pnpm exec galacean-docs search build --config site/docs.config.json

# 执行项目自己的前端构建，产出 site/dist/index.html。
pnpm exec galacean-docs routes build --config site/docs.config.json
```

先生成已启用的内容，再构建搜索索引；前端构建完成后生成静态路由。项目未使用的文档区可省略相应内容命令。前端构建需将生成的 `data/` 与资源一起发布，或由应用指向数据的发布前缀。

## 内容来源

### API 与包 README

`api generate` 默认为最新配置的 SemVer 版本生成全部已配置包的文档。可用 `--version <tag>` 选择历史版本，用 `--force` 强制重建已有版本。

历史 tag 中尚不存在的包目录会跳过，并在快照中记录该版本不可用的包；已有版本数据会保留，后续生成、翻译提取和语言同步会复用该记录。已有目录缺少 `package.json`、包名或版本不匹配、安装与编译失败仍会报错。若该 tag 中所有配置包都不存在，则生成失败。

```sh
pnpm exec galacean-docs api generate --config site/docs.config.json --version 1.3.0 --force
```

包默认使用 `api.repository`、`api.versions` 和项目的 `sourceLocale`。独立仓库的包只需增加 `source`：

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

`source.repository` 和 `source.versions` 必须同时声明，`sourceLocale` 和 `sourceLinkTemplate` 可选。`directory: "."` 表示来源仓库根目录，入口和声明路径须与该仓库的 TypeScript 构建一致。相同来源的包一起构建，所有选中来源成功后才发布统一 manifest；各自保留版本、提交、注释语言和翻译档案。`--version` 只选择配置了该标签的来源；按包名生成时，需包含同一来源的全部包。所有包均声明 `source` 时，可省略默认仓库和版本。GitHub 源码及 README 资源链接自动使用包自己的仓库，其他托管平台可声明 `sourceLinkTemplate`。

manifest 中每个版本（含 `current`）都必须带有仓库 `source`，缺少该信息的 API 数据需要重新生成。单来源与多来源的翻译任务哈希统一包含实际仓库地址；使用旧哈希格式创建的任务须重新提取后再应用译文。

API 清单包含声明归属于当前配置包的公开导出，保留包内别名和命名空间导出。依赖的再导出由所属包提供文档，不重复进入当前包的导航、搜索和路由。跨包引用通过符号身份指向所属包的源码声明，对歧义名称不做猜测。

设置 `api.typedocOptions.excludeNotDocumented: false` 可保留无注释的公开 API，与包归属规则独立。强制重建会更新版本引用文件，内容寻址快照仍不可变。

`package-readmes build` 使用 `api.packages[].readme.files` 中的显式映射。README 的 `readme.sourceLocale` 默认使用项目 `sourceLocale`，文件名可使用任意约定，包括下划线。

### 本地手册

本地集合从来源目录读取 `navigation.json` 和 `<locale>/<slug>.md`：

```text
site/manual/
├── navigation.json
└── en/
    └── getting-started.md
```

最小 `navigation.json`：

```json
[
  {
    "slug": "getting-started",
    "title": { "en": "Getting started" },
    "group": { "en": "Guides" }
  }
]
```

按需在对应语言目录维护译文，并补充该语言的 `title`/`group`。缺译时使用有效归档或带标识的原文回退，无需预建占位文件。

集合可通过 `section` 声明分类，例如 `{ "en": "Developer documentation", "zh-CN": "开发文档" }`，需提供所有启用语言的非空名称。该字段在侧栏显示不可点击、不可折叠的分类标题，不增加菜单层级，也不改变来源分组、路由和翻译标识。集合按配置顺序展示，分类相同的相邻集合共用一个标题。文档级 `group` 继续表示可折叠菜单路径。

### 语雀手册

语雀集合支持整库同步（`source.mode: 'repo'`）和指定文档（`source.mode: 'documents'`）。配置 `baseURL`、`tokenEnv`、`locale`，再根据[来源类型](src/config/types.ts)提供 `namespace` 或 `documents`。

`tokenEnv` 填写保存 Token 的环境变量名。`manual sync` 拉取所配置的内容，生成用于渲染和翻译的本地手册数据。

## 搜索索引

`search build` 合并手册、API 符号和包 README。项目特有内容可通过 `search.sources` 指向 JSON `SearchRecord[]` 文件，并在 `search.categories` 声明自定义分类：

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

将这些字段合并进项目配置，并在运行时声明相同的分类和页面。分类格式为 `{ key, title, icon?, page? }`，key 必须唯一，不能使用 `all`、`manual`、`api`。

业务内容提取由站点适配器负责，共享索引器负责校验、按目标语言分配记录、按 `sourceLocale` 生成拼音并输出完整索引。每个目标语言提供一条记录，复用未翻译内容时保留真实 `sourceLocale`。搜索源缺失或非法时构建失败。

记录支持文档目标、带可选查询参数与锚点的页面目标，以及 HTTP(S) 外链，详见 [SearchRecord](../docs-site/src/search/source.ts)。页面目标必须引用 `pages` 中声明的站内页面；`routes build` 校验其静态入口，忽略查询参数和锚点。外链无需静态入口。嵌入应用通过自己的链接函数生成 URL。

## 路由与部署

通过 `routePaths` 定义独立站点的文档区路径：

```json
{
  "routePaths": {
    "home": "/help/:locale/",
    "manual": "/help/:locale/guides/",
    "api": "/reference/:locale/"
  }
}
```

模板以 `/` 开始和结束，且包含一个 `:locale` 路径段。运行时共用这些模板，使静态页面、sitemap 和语言替代链接与浏览器路由一致。搜索索引保存目标对象，不保存部署 URL。

`routes build` 需要 `siteName`，并读取 `distDirectory` 下的 `index.html`。仅在 `pages` 显式声明 `{ "slug": null }` 时生成独立首页；只接入手册或 API 时无需声明首页。

| 环境变量 | 用途 |
| --- | --- |
| `SITE_BASE_PATH` | 部署挂载路径，默认 `/`，需与运行时 `baseURL` 和前端资源路径一致。 |
| `VITE_SITE_ORIGIN` | 用于生成完整 canonical URL 和 sitemap 的公开站点 origin。 |

## 翻译流程

### 语言与范围

`locales` 决定项目启用语言。运行时内置 14 种界面语言，并通过 `i18n` 支持额外语言定义和字典，详见[运行时语言配置](../docs-site/README-zh_CN.md#语言与文案)。规范化后重复的语言 ID 和冲突的语言映射键会报错。

API 源语言由 `sourceLocale` 指定，手册使用各集合的 `source.locale`，README 使用 `readme.sourceLocale` 或项目默认值。`all` 仅指当前配置语言，并按每份文档排除其实际源语言。

安装或校验内置 agent skill：

```sh
pnpm exec galacean-docs skills sync
pnpm exec galacean-docs skills sync --check
```

[API 翻译 skill](skills/api-documentation-translation/SKILL.md) 和[手册/README 翻译 skill](skills/manual-documentation-translation/SKILL.md) 提供结果格式与校验要求。未指定语言时提供源语言选择、目标多选与全选；已明确的选择直接执行。

### 提取、翻译与应用

```sh
pnpm exec galacean-docs api locales sync --config site/docs.config.json
pnpm exec galacean-docs api extract --config site/docs.config.json --source-locale en --target-locales all --dry-run
pnpm exec galacean-docs manual extract --config site/docs.config.json --source-locale all --target-locales all --dry-run
pnpm exec galacean-docs package-readmes extract --config site/docs.config.json --target-locales all --dry-run
```

`--dry-run` 只预览，不创建任务文件。去掉该参数后重新提取，翻译任务字段，再将结果文件保存到任务旁。

- `api extract` 默认选择最新配置版本，历史版本使用 `--version`。
- `--target-locales` 接受逗号分隔列表或 `all`；`--locale` 为单目标别名，与其互斥。
- `--packages` 限制 API/README 范围；`--collections`、`--pages` 限制手册范围。
- `api locales sync` 从已验证模型补齐语言引用文件，不重建源码标签；模型损坏仍会报错。

替换示例中的任务与结果路径，执行对应命令：

```sh
pnpm exec galacean-docs api apply --config site/docs.config.json path/to/task.json path/to/result.json
pnpm exec galacean-docs manual apply --config site/docs.config.json path/to/task.json path/to/result.json
pnpm exec galacean-docs package-readmes apply --config site/docs.config.json path/to/task.json path/to/result.json
```

每个 apply 命令接受一组或多组 task/result 对。API 结果包含 `locale`、`version`、`sourceHash` 和 `translations`。合并任务中的 `reusableTranslations` 与新译字段，形成完整结果；复用依据为归档中的逐字段源文指纹，字段 key 相同不足以证明可复用。

手册/README 结果包含 `locale`、`sourceHash`、译文 `content`、`title` 和 `group`。工具校验 Markdown 保护语法、HTML 标签树与属性、代码、占位符和内部标题链接。显式维护的目标文件优先，需要直接修改，archive apply 不会覆盖。缺少匹配源文元数据的旧归档保留供复核，不自动视为最新译文。

应用译文后，按构建顺序重新生成受影响内容、搜索索引、前端与静态路由，再检查覆盖情况：

```sh
pnpm exec galacean-docs translations status --config site/docs.config.json
pnpm exec galacean-docs translations check --config site/docs.config.json --require-complete
```

严格检查在必需译文不完整时失败。工具不会自动调用翻译服务。

### 临时任务与持久归档

以下路径均相对于 `translationDirectory`，默认值为 `tmp/docs-tools`：

| 目录 | 内容 |
| --- | --- |
| `api-translation/`、`manual-translation/`、`package-readmes-translation/` | 可清理的任务与结果文件。 |
| `translation-cache/api/` | 持久 API 翻译归档。 |
| `translation-cache/manual/`、`translation-cache/package-readmes/` | 持久译文正文与提交元数据。 |

清理生成数据时保留 `translation-cache`，临时 CI 工作区也需恢复和保存该目录。

## 命令参考

通过 `pnpm exec galacean-docs --help` 查看参数格式。需要配置的命令均将 `--config <path>` 放在其他参数之前。

| 命令 | 用途 |
| --- | --- |
| `api generate` | 生成 API 数据，支持 `--version`、`--force` 和位置参数包 key。 |
| `api status` | 检查生成与译文归档状态，可选 `--version`。 |
| `api locales sync` | 从已有模型补齐语言引用文件，可选 `--version`。 |
| `api extract` / `api apply` | 提取 API 翻译任务并应用结果。 |
| `api translations migrate` | 从现有快照导入完整译文，可选 `--version`。 |
| `api snapshots clean` | 清理未被引用的 API 快照。 |
| `manual sync` | 同步本地或语雀集合。 |
| `manual extract` / `manual apply` | 提取手册翻译任务并应用结果。 |
| `manual translations migrate` | 通过 `<collection> <locale> <legacy-dir>` 三元组导入旧译文。 |
| `package-readmes build` | 生成多语言包 README 数据。 |
| `package-readmes extract` / `package-readmes apply` | 提取 README 翻译任务并应用结果。 |
| `search build` | 构建所有语言的搜索索引。 |
| `routes build` | 前端构建后生成并校验静态路由。 |
| `translations status` / `translations check` | 查看覆盖情况，`check --require-complete` 要求完整译文。 |
| `skills sync` | 安装内置翻译 skill，`--check` 校验安装结果。 |

## 开发

在 tooling 仓库根目录执行：

```sh
pnpm --filter @galacean/docs-tools test --run
pnpm --filter @galacean/docs-tools check:ts
```
