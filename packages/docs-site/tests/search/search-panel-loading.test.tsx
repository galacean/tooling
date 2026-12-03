// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commonMessages } from '../../src/i18n/messages';
import type { SearchResult } from '../../src/search';
import { SearchPanel } from '../../src/components/search/search-panel';

const showModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
const result: SearchResult = { category: 'api', name: 'Player', summary: '', keywords: '', sourceLocale: 'en', url: '/en/api/Player/' };
const props = {
  locale: 'en', brandLabel: 'Docs', brandMarkURL: '/logo.svg', historyKey: 'search:en',
  messages: commonMessages.en, categories: [{ key: 'api', label: 'API' }], close: () => undefined,
};

function deferred<T>() {
  let complete!: (value: T) => void;
  const promise = new Promise<T>(resolve => { complete = resolve; });

  return { promise, resolve: complete };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => '["Recent query"]'), setItem: vi.fn() });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.setAttribute('open', ''); } },
    close: { configurable: true, value() { this.removeAttribute('open'); } },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const [key, descriptor] of [['showModal', showModal], ['close', close]] as const) {
    if (descriptor === undefined) { Reflect.deleteProperty(HTMLDialogElement.prototype, key); } else { Object.defineProperty(HTMLDialogElement.prototype, key, descriptor); }
  }
});

it('shows stored history immediately and keeps it visible while the index loads', async () => {
  const pending = deferred<SearchResult[]>();
  const loadItems = vi.fn(() => pending.promise);

  render(<SearchPanel {...props} loadItems={loadItems} />);
  expect(screen.getByRole('button', { name: 'Recent query' })).toBeDefined();
  expect(screen.queryByText(commonMessages.en.loading)).toBeNull();
  await waitFor(() => expect(loadItems).toHaveBeenCalledOnce());
  await act(async () => { pending.resolve([result]); });
  expect(screen.getByRole('button', { name: 'Recent query' })).toBeDefined();
  expect(screen.queryByText(commonMessages.en.loading)).toBeNull();
});

it('starts a retained query in loading state and reopens resolved results without refetching', async () => {
  const pending = deferred<SearchResult[]>();
  const loadItems = vi.fn(() => pending.promise);
  const view = render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);

  expect(screen.getByText(commonMessages.en.loading)).toBeDefined();
  expect(screen.queryByText(commonMessages.en.noResults)).toBeNull();
  await act(async () => { pending.resolve([result]); });
  expect(await screen.findByRole('link', { name: 'Player' })).toBeDefined();
  view.unmount();
  render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);
  expect(screen.getByRole('link', { name: 'Player' })).toBeDefined();
  expect(screen.queryByText(commonMessages.en.loading)).toBeNull();
  expect(loadItems).toHaveBeenCalledOnce();
});

it('reuses an in-flight request after closing and keeps locale indexes separate', async () => {
  const english = deferred<SearchResult[]>();
  const chinese = deferred<SearchResult[]>();
  const loadItems = vi.fn((locale: string) => locale === 'en' ? english.promise : chinese.promise);
  const first = render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);

  await waitFor(() => expect(loadItems).toHaveBeenCalledOnce());
  first.unmount();
  const second = render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);

  expect(loadItems).toHaveBeenCalledOnce();
  await act(async () => { english.resolve([result]); });
  expect(await screen.findByRole('link', { name: 'Player' })).toBeDefined();
  second.rerender(<SearchPanel {...props} locale="zh-CN" initialQuery="Player" loadItems={loadItems} />);
  expect(screen.queryByRole('link', { name: 'Player' })).toBeNull();
  await waitFor(() => expect(loadItems).toHaveBeenCalledWith('zh-CN'));
  await act(async () => { chinese.resolve([{ ...result, url: '/zh-CN/api/Player/' }]); });
  expect((await screen.findByRole('link', { name: 'Player' })).getAttribute('href')).toBe('/zh-CN/api/Player/');
});

it('can retry a failed request and cache the recovered results', async () => {
  const loadItems = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce([result]);
  const view = render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);

  expect(await screen.findByRole('alert')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: commonMessages.en.retry }));
  expect(await screen.findByRole('link', { name: 'Player' })).toBeDefined();
  view.unmount();
  render(<SearchPanel {...props} initialQuery="Player" loadItems={loadItems} />);
  expect(screen.getByRole('link', { name: 'Player' })).toBeDefined();
  expect(loadItems).toHaveBeenCalledTimes(2);
});
