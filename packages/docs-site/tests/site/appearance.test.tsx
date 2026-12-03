// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commonMessages, DocsPortal, DocsSite } from '@galacean/docs-site';
import type { DocsSiteAppearance } from '@galacean/docs-site';

function renderSite(appearance?: DocsSiteAppearance) {
  return render(<DocsSite config={{
    baseURL: '/', locales: ['en'], defaultLocale: 'en', manual: false,
    brandLabel: 'Example', brandMarkURLs: { light: '/light.svg', dark: '/dark.svg' },
    messages: () => ({ ...commonMessages.en, manualIntro: '' }),
    ...(appearance === undefined ? {} : { appearance }),
  }} pages={[{ slug: null, footer: false, render: () => <DocsPortal><span data-testid="overlay">Overlay</span></DocsPortal> }]} />);
}

beforeEach(() => {
  window.history.replaceState({}, '', '/en/');
  window.localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('shared site appearance', () => {
  it('keeps the default brand label when appearance is omitted', async () => {
    renderSite();

    const brand = await screen.findByRole('link', { name: 'Example' });

    expect(brand.textContent).toBe('Example.');
    expect(brand.classList.contains('is-mark-only')).toBe(false);
  });

  it('applies consumer tokens to the shared root and keeps a mark-only brand accessible', async () => {
    renderSite({ brandMode: 'mark', style: { '--site-content-width': '1226px', '--site-accent': '#dd3f17' } });
    const brand = await screen.findByRole('link', { name: 'Example' });
    const root = document.querySelector<HTMLElement>('.docs-root')!;
    const overlay = await screen.findByTestId('overlay');

    expect(brand.textContent).toBe('');
    expect(brand.classList.contains('is-mark-only')).toBe(true);
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('/light.svg');
    expect(root.style.getPropertyValue('--site-content-width')).toBe('1226px');
    expect(root.style.getPropertyValue('--site-accent')).toBe('#dd3f17');
    expect(overlay.closest('.docs-root')).toBe(root);

    fireEvent.click(screen.getByRole('button', { name: 'Theme' }));
    fireEvent.click(screen.getByRole('option', { name: 'Dark' }));

    await waitFor(() => expect(root.dataset['theme']).toBe('dark'));
    expect(overlay.closest('.docs-root')).toBe(root);
    expect(brand.querySelector('img')?.getAttribute('src')).toBe('/dark.svg');
    expect(root.style.getPropertyValue('--site-accent')).toBe('#dd3f17');
  });

  it('provides an isolated style boundary for standalone overlays', () => {
    render(<DocsPortal><span data-testid="standalone">Standalone</span></DocsPortal>);

    const root = screen.getByTestId('standalone').closest<HTMLElement>('.docs-root');

    expect(root?.dataset['layout']).toBe('embedded');
    expect(root?.dataset['theme']).toBe('light');
    expect(root?.parentElement).toBe(document.body);
  });
});
