import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { ThemeProvider } from '../theme/ThemeContext';
import { AuthPage } from './AuthPage';

const auth = vi.hoisted(() => ({ user: null, loading: false, login: vi.fn().mockResolvedValue(undefined), register: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth }));

describe('sign in and registration', () => {
  it('shows the password on request and keeps the destination when switching forms', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const user = userEvent.setup();
    render(<I18nProvider><ThemeProvider><MemoryRouter initialEntries={[{ pathname: '/anmelden', state: { from: '/fortschritt' } }]}><Routes>
      <Route path="/anmelden" element={<AuthPage />} />
      <Route path="/registrieren" element={<AuthPage register />} />
      <Route path="/fortschritt" element={<h1>Destination</h1>} />
    </Routes></MemoryRouter></ThemeProvider></I18nProvider>);

    await user.click(screen.getByRole('link', { name: 'Create account' }));
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'Casey');
    await user.type(screen.getByLabelText('Email address'), 'casey@example.test');
    const password = screen.getByLabelText('Password');
    await user.type(password, 'long-enough-1');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(auth.register).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(auth.register).toHaveBeenCalledWith('casey@example.test', 'long-enough-1', 'Casey');
    expect(await screen.findByRole('heading', { name: 'Destination' })).toBeInTheDocument();
  });
});
