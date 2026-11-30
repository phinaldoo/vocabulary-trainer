import { readFileSync } from 'node:fs';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeSelect } from '../components/ThemeSelect';
import { I18nProvider } from '../i18n';
import { ThemeProvider, themeStorageKey } from './ThemeContext';

const bootstrap = readFileSync('public/theme.js', 'utf8');
const themeColors = { light: '#f8f8f8', dark: '#141414' };

describe('appearance preference', () => {
  let media: MediaQueryList;
  let changes: EventTarget;

  beforeEach(() => {
    window.localStorage.clear();
    changes = new EventTarget();
    media = {
      matches: false,
      media: '(prefers-color-scheme: dark)',
      addEventListener: vi.fn((type, listener) => changes.addEventListener(type, listener)),
      removeEventListener: vi.fn((type, listener) => changes.removeEventListener(type, listener)),
    } as unknown as MediaQueryList;
    vi.stubGlobal('matchMedia', vi.fn(() => media));
    document.head.innerHTML = `<meta name="theme-color" content="${themeColors.light}">`;
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.theme;
  });

  function systemChanges(dark: boolean) {
    Object.defineProperty(media, 'matches', { value: dark, configurable: true });
    act(() => { changes.dispatchEvent(new Event('change')); });
  }

  function mount() {
    return render(<StrictMode><I18nProvider><ThemeProvider><ThemeSelect /></ThemeProvider></I18nProvider></StrictMode>);
  }

  it('follows the system by default and reacts to OS changes', () => {
    const view = mount();
    expect(screen.getByRole('combobox', { name: 'Appearance' })).toHaveValue('system');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    systemChanges(true);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', themeColors.dark);
    systemChanges(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', themeColors.light);
    view.unmount();
    expect(media.removeEventListener).toHaveBeenCalledTimes(2); // StrictMode + unmount
  });

  it('persists explicit choices across visits and resumes system tracking', async () => {
    const user = userEvent.setup();
    let view = mount();
    await user.selectOptions(screen.getByRole('combobox'), 'dark');
    expect(window.localStorage.getItem(themeStorageKey)).toBe('dark');
    view.unmount();
    view = mount();
    expect(screen.getByRole('combobox')).toHaveValue('dark');
    systemChanges(true);
    systemChanges(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.selectOptions(screen.getByRole('combobox'), 'light');
    systemChanges(true);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.selectOptions(screen.getByRole('combobox'), 'system');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem(themeStorageKey)).toBe('system');
    view.unmount();
  });

  it.each(['dark', null])('syncs a preference change from another tab (%s)', value => {
    if (value === null) window.localStorage.setItem(themeStorageKey, 'dark');
    mount();
    act(() => {
      if (value === null) window.localStorage.clear();
      else window.localStorage.setItem(themeStorageKey, value);
      window.dispatchEvent(new StorageEvent('storage', { key: value === null ? null : themeStorageKey }));
    });
    expect(screen.getByRole('combobox')).toHaveValue(value ?? 'system');
    expect(document.documentElement).toHaveAttribute('data-theme', value === 'dark' ? 'dark' : 'light');
  });

  it('keeps theme switching usable when local storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    const user = userEvent.setup();
    mount();
    await user.selectOptions(screen.getByRole('combobox'), 'dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it.each([
    [null, true, 'dark'], [null, false, 'light'], ['dark', false, 'dark'],
    ['light', true, 'light'], ['system', true, 'dark'], ['invalid', true, 'dark'],
  ] as const)('applies %s with system dark=%s before React and preserves it on mount', (saved, dark, expected) => {
    if (saved) window.localStorage.setItem(themeStorageKey, saved);
    Object.defineProperty(media, 'matches', { value: dark, configurable: true });
    new Function('window', 'document', bootstrap)(window, document);
    expect(document.documentElement).toHaveAttribute('data-theme', expected);
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta).toHaveAttribute('content', themeColors[expected]);
    mount();
    expect(document.documentElement).toHaveAttribute('data-theme', expected);
    expect(meta).toHaveAttribute('content', themeColors[expected]);
  });

  it('boots with system appearance when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    Object.defineProperty(media, 'matches', { value: true, configurable: true });
    new Function('window', 'document', bootstrap)(window, document);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});
