# @galacean/docs-site

[English](README.md)

多语言 API 与手册文档站点的 React 运行时，提供搜索、主题和语言切换。可通过 `DocsSite` 创建独立站点，也可将 `Manual`、`API` 和 `SiteShell` 集成到已有应用。

文档数据由 [@galacean/docs-tools](../docs-tools/README-zh_CN.md) 生成。CLI 负责内容生成，本包负责浏览器中的渲染、导航和展示。

## 安装

要求 React 19。安装运行时及其 peer dependencies：

```sh
pnpm add @galacean/docs-site react react-dom react-markdown remark-gfm highlight.js
```

在应用入口引入一次 `@galacean/docs-site/index.css`。

## 快速开始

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

`DocsSite` 自带 `BrowserRouter`，应挂载在其他 Router 之外。React Router 随 `DocsSite` 挂载时加载，自定义页面使用 `DocsLink` 进行站内导航。

该示例在 `/docs/:locale/manual/` 开启手册，从 `/docs/data/manual/` 读取生成数据。访问手册前需生成并发布数据，同时提供配置中引用的 Logo 资源。

## 独立站点配置

浏览器配置显式传给 `DocsSite`，生成配置放在 CLI 的 `docs.config` 文件中。两端保持 `locales`、`routePaths` 和页面声明一致。

| 选项 | 用途 |
| --- | --- |
| `baseURL` | Router 挂载路径，例如 `/docs/`。 |
| `dataBaseURL` | 位于 `data/` 之前的发布前缀，默认使用 `baseURL`。应用选择本地或 CDN 地址，并将生成数据发布到该位置。 |
| `manual` | `true` 加载 `data/manual/`，`false` 关闭手册，`{ dataURL }` 指定独立手册目录。 |
| `api` | 提供 `DocsSiteAPIOptions<Locale>` 后开启 API 页面。 |
| `routePaths` | 各文档区的路由模板，默认为 `/:locale/`、`/:locale/manual/`、`/:locale/api/`，相对于 `baseURL`。 |
| `getSearchDataURL` | 覆盖默认搜索索引地址 `<dataBaseURL>data/search/<locale>.json`。 |
| `localeLabels` | 覆盖语言菜单的显示名称。 |

API 选项包含 `sourceLinkTemplate`、`rawAssetURLTemplate` 和 `packageReadmes` 映射。完整运行时配置见[配置类型](src/config/types.ts)，生成与部署路径见 [CLI README](../docs-tools/README-zh_CN.md)。

### 自定义页面与布局

首页使用 `slug: null`。普通页面提供 `slug`、所有启用语言的 `title` 和 `render(locale)`。`bindDocsSitePages` 可将可序列化的页面声明与渲染函数绑定：首页使用键 `/`，普通页面使用各自的 slug。如果没有名为 `home` 的页面，首页也可使用键 `home`。

| 页面选项 | 行为 |
| --- | --- |
| `icon` | 文档页面切换器的前置图标。 |
| `trailingIcon: 'external'` | 菜单末尾图标。 |
| `external` | 菜单目标在新标签页打开，页面原有路由仍可访问；与 `trailingIcon` 独立配置。 |
| `layout: 'document'` | 自定义页面使用文档区的紧凑页头和页面切换器。 |
| `footer: false` | 页面自带页脚时关闭默认页脚。 |

自定义文档页面可用 `DocsPageLayout` 的 `title`、`sidebarLabel`、`sidebar` 与子内容组合布局，获得侧栏宽度调整、收起控制和移动端目录。侧栏使用 `DocsSidebarGroup` 和 `DocsSidebarLink` 可复用手册的分组导航。

## 集成到已有应用

宿主控制语言、当前选中项和 URL。数据源读取生成内容，`href` 回调将文档目标转换成宿主路由。

### 手册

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

该数据源从 `/published/data/manual/` 读取导航、概览和正文。传入 `navigation={{ location, navigate }}` 可接入客户端路由，默认使用浏览器原生导航。`messages` 接受部分公共文案覆盖。

### API 文档

通过 `createAPISource({ baseURL, locales, repository? })` 创建数据源，再给 `API` 传入 `source`、`locale`、`selection` 和 `href`。

- `selection` 包含 `packageKey`、`version`、`entryKey` 和可选的原始符号名；省略时显示包列表。
- `href` 接收 API 首页、包或符号目标，成员锚点位于 `anchor`。
- `onPackageChange` 和 `onVersionChange` 由宿主按自己的路由策略更新选中项。

详细定义见 [API 属性](src/components/api/api-reference.tsx)和[选中项类型](src/data/api-selection.ts)。

### 共用站点外壳

用 `SiteShell` 包裹组件，通过 children 共享语言、导航、主题、页面标题和侧栏状态。按需提供 `languages`、`search` 和 `metadata`，完整定义见[外壳属性](src/components/site/site-shell.tsx)。

Logo 复用菜单中 `key: 'home'` 的目标地址；省略该菜单项时指向 `/`。独立站点和静态 404 页的首页链接指向部署根路径。

## 搜索

CLI 按语言生成保存文档目标的索引，运行时再将目标转换为应用 URL。

嵌入场景将 `createDocsSearch({ baseURL, locales, manual: href })` 传给 `SiteShell` 的 `search`。需要其他结果类型时补充 `api`、`page` 链接函数。自定义加载器也可通过 `resolveSearchItems` 使用这些函数。

### 分类

手册和 API 分类跟随启用的文档区。通过 `DocsSiteOptions.search.categories` 声明其他分类：

```ts
const categories = [{
  key: 'examples',
  title: { en: 'Examples', 'zh-CN': '示例' },
  page: 'examples',
}] as const;
// 传入 config.search = { categories }，并声明一个 examples 页面。
```

每个分类需提供唯一 key 和所有启用语言的标题，不能使用保留值 `all`、`manual`、`api`；`icon` 可选。`page` 将业务页面 slug 绑定到每次打开搜索时选中的分类。首页及未绑定页面选择全部。关闭后保留查询词，每次打开（含快捷键）时根据当前页面重新选择分类。每个分类独立计算结果数量和展示上限。

嵌入宿主向 `SiteShell` 传入 `searchCategories` 和 `searchCategory`。独立使用 `SearchPanel` 时显式传入 `categories: { key, label, icon? }[]`。

### 目标与加载

| `SearchRecord.target` | URL 生成方式 |
| --- | --- |
| 文档目标 | `manual` 或 `api` 链接函数。 |
| `{ kind: 'page', locale, slug, query?, anchor? }` | `page` 链接函数，独立站点可用 `searchPageHref(routes, target)`。 |
| `{ kind: 'external', locale, url }` | HTTP(S) 地址，在新标签页打开。 |

自定义页面通过 `useDocsLocation` 响应搜索结果导航，包括页面已挂载时的查询参数变化。额外索引源在 [docs-tools](../docs-tools/README-zh_CN.md#搜索索引) 中配置。

搜索历史立即显示，无需等待索引。面板尺寸在视口内保持稳定，并按加载函数和语言复用进行中的请求及已加载索引。数据源配置不变时，保持 `loadItems`（或 Shell 的 `search` 回调）引用稳定；加载失败可重试。

## 语言与文案

内置公共界面语言为 `en`、`zh-CN`、`zh-TW`、`ja`、`ko`、`de`、`pt`、`es`、`fr`、`tr`、`ar`、`ru`、`uk`、`th`。项目只启用所需语言，升级依赖不会自动扩大发布范围。

```ts
import { builtInLocales, createMessageCatalog } from '@galacean/docs-site';

const allLanguages = createMessageCatalog(builtInLocales);
const { locales, messages } = createMessageCatalog(['en', 'zh-CN'], {
  en: { projectTitle: 'Project' },
  'zh-CN': { projectTitle: '项目' },
});
```

使用 `builtInLocales` 启用所有内置语言，或传入明确的语言列表启用子集。公共界面、通用手册介绍和计数标签均有内置默认值，不必提供空业务字典。新增业务键必须覆盖所有启用语言，业务文案覆盖同名公共键。计数按语言处理数字与复数。

内容语言使用规范 BCP 47 标签，构建与运行时使用同一份 `locales`；README 显式文件映射仍可使用带下划线的文件名。语言工具和类型均从包主入口导出，该入口也支持 Node；浏览器 API 在对应功能执行时访问。

### 自定义语言与内容回退

`i18n.localeDefinitions` 定义语言标签、方向和脚本，`i18n.commonMessages` 覆盖公共文案或提供其他语言的完整字典。将同一份 `i18n` 传给 `createMessageCatalog(locales, productMessages, i18n)` 和 `DocsSite`。通过 `getCommonMessageIssues(locale, i18n)` 检查缺项。语言匹配区分简繁中文及区域语言的书写系统。

导航时同步设置 `html.lang` 与 `html.dir`。阿拉伯语采用 RTL 布局，代码与签名保留 LTR 隔离；日期、搜索规范化和语言菜单使用对应 locale。

- 手册缺译时保留正文真实语言并显示原文提示。
- API 注释正文跟随页面语言，不显示原文语言标记；类型浮层和搜索结果也不显示此类标记。翻译元数据继续供数据工具使用。
- README 保留来源语言。有覆盖元数据时，纯原文回退正文不列为静态元信息中的已翻译语言替代页。

独立使用 Markdown、HTML 和图片查看器时可覆盖文案；未配置站点时使用英文默认值。

## 样式与代码高亮

`DocsSite` 和 `SiteShell` 均支持 `appearance`。Logo 已包含产品名时设置 `brandMode: 'mark'`，品牌链接仍保留可访问名称；省略该选项时继续显示图片、文字与装饰圆点。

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

这些变量应用到受主题管理的根节点。业务容器读取同一内容宽度和边距即可与页头对齐；省略布局变量时保留原有页头边距、间隔和 Logo 尺寸约束。`--site-error` 提供统一的浅色 / 深色错误颜色。业务页面自身的配色和布局仍由消费方维护。

浮层可使用公共导出的 `DocsPortal`，自动挂载到当前文档主题根节点；独立使用时自动提供隔离的 `DocsRoot`，消费方无需自行查询 `.docs-root`。


页面样式作用于 `.docs-root`。在该元素上覆盖 CSS 变量，例如用 `--site-link` 控制链接颜色、`--site-accent` 控制焦点和选中态颜色。深色主题使用 `.docs-root[data-theme='dark']` 单独设置。

Markdown 和 HTML 代码块支持 TypeScript、JSON、Bash、纯文本（`text`、`txt`、`plaintext`）和 HTML/XML。显式指定的未知语言按纯文本展示，不产生警告；`nohighlight` 和 `no-highlight` 禁用高亮；未指定语言时自动检测。

在渲染前注册额外语言：

```ts
import hljs from 'highlight.js/lib/core';
import glsl from 'highlight.js/lib/languages/glsl';

hljs.registerLanguage('glsl', glsl);
```

## 开发

在 tooling 仓库根目录执行：

```sh
pnpm --filter @galacean/docs-site build
pnpm --filter @galacean/docs-site test --run
pnpm --filter @galacean/docs-site check:ts
```
