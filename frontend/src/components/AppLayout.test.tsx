import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { AppLayout } from './AppLayout';

const auth = vi.hoisted(() => ({ user: { display_name: 'Alex Rivera', role: 'user' }, logout: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth }));
function setup(url = '/') {
  return render(<I18nProvider><MemoryRouter initialEntries={[url]}><AppLayout><main>Page</main></AppLayout></MemoryRouter></I18nProvider>);
}

describe('app navigation', () => {
  beforeEach(() => { auth.user.role = 'user'; });

  it('reaches every area on phones and names settings with the visible initials', () => {
    setup();
    const mobile = screen.getByRole('navigation', { name: 'Mobile main navigation' });
    expect(within(mobile).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/lernen', '/vokabeln', '/verben', '/fortschritt']);
    expect(screen.getByRole('link', { name: 'AR Open settings' })).toHaveAttribute('href', '/einstellungen');
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(document.querySelector(skip.getAttribute('href')!)).toContainElement(screen.getByText('Page'));
  });

  it('offers the admin area in both navigations', () => {
    auth.user.role = 'admin';
    setup();
    expect(screen.getAllByRole('link', { name: 'Admin' })).toHaveLength(2);
  });

  it('keeps the verb collection while switching between its pages', () => {
    setup('/verben/lernen?deck=verbs');
    const tabs = screen.getByRole('navigation', { name: 'Special verbs' });
    expect(within(tabs).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/verben?deck=verbs', '/verben/lernen?deck=verbs', '/verben/vokabeln?deck=verbs', '/verben/fortschritt?deck=verbs',
    ]);
    expect(within(tabs).getByRole('link', { name: 'Learn' })).toHaveAttribute('aria-current', 'page');
  });
});
