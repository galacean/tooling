import { expect, it } from 'vitest';
import { apiRepositoryOptions, repositoryFileURL } from '../../src/data/api-repository';
import { resolveAPIReadmeImage, resolveAPIReadmeLink } from '../../src/data/api-readme';

it('resolves source files and README assets against the package repository', () => {
  const options = apiRepositoryOptions({ repository: 'https://github.com/example/components.git' }, {
    sourceLinkTemplate: 'https://github.com/example/runtime/blob/{commit}/{path}#L{line}',
    rawAssetURLTemplate: 'https://raw.githubusercontent.com/example/runtime/main/{path}{search}',
    packageReadmes: { components: { en: 'README.md' } },
  });

  expect(repositoryFileURL(options.sourceLinkTemplate)?.('abc', 'components/index.ts')).toBe('https://github.com/example/components/blob/abc/components/index.ts');
  expect(options.rawAssetURLTemplate).toBe('https://raw.githubusercontent.com/example/components/main/{path}{search}');
  expect(options.packageReadmes).toEqual({ components: { en: 'README.md' } });
});

it('resolves README links and images from explicit root and plugin directories', () => {
  const options = { locales: ['en', 'zh-CN'], packageReadmes: {
    components: { en: 'README.md', 'zh-CN': 'README-zh_CN.md' },
    plugin: { en: 'plugin-packages/plugin/README.md' },
  }, getPackageHref: (locale: string, key: string) => `/${locale}/api/${key}/`,
  getRepositoryURL: (pathname: string) => pathname };

  expect(resolveAPIReadmeLink('components', './components/swiper/index.md', options)).toBe('/components/swiper/index.md');
  expect(resolveAPIReadmeLink('components', './README-zh_CN.md#usage', options)).toBe('/zh-CN/api/components/#usage');
  expect(resolveAPIReadmeLink('plugin', './demo/index.html', options)).toBe('/plugin-packages/plugin/demo/index.html');
  expect(resolveAPIReadmeImage('components', './images/example.png', path => path, 'README.md')).toBe('/images/example.png');
});

it('keeps explicit templates and site asset overrides scoped to the same repository', () => {
  const fallback = { sourceLinkTemplate: 'https://example.test/{commit}/{path}#L{line}' };

  expect(apiRepositoryOptions({ repository: 'https://git.example.test/components.git' }, fallback)).toEqual({});
  expect(repositoryFileURL(apiRepositoryOptions({ repository: 'https://git.example.test/components.git', sourceLinkTemplate: fallback.sourceLinkTemplate }).sourceLinkTemplate)?.('abc', 'file.ts')).toBe('https://example.test/abc/file.ts');
  expect(apiRepositoryOptions({ repository: 'https://git.example.test/components.git', sourceLinkTemplate: fallback.sourceLinkTemplate },
    { ...fallback, rawAssetURLTemplate: 'https://cdn.example.test/{path}' }).rawAssetURLTemplate).toBe('https://cdn.example.test/{path}');
});

it('resolves relative links from the directory of the displayed README', () => {
  const options = {
    locales: ['en', 'zh-CN'],
    packageReadmes: { plugin: { en: 'README.md', 'zh-CN': 'docs/zh/README.md' } },
    getPackageHref: (locale: string, key: string) => `/${locale}/api/${key}/`,
    getRepositoryURL: (pathname: string) => pathname,
  };

  expect(resolveAPIReadmeLink('plugin', './guide.md', options, 'docs/zh/README.md')).toBe('/docs/zh/guide.md');
});
