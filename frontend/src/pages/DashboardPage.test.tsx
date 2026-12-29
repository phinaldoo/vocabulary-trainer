import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import { DashboardPage } from './DashboardPage';

const mockApi = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ user: { role: 'user', language: 'en', daily_goal: 25, selected_deck_id: 'deck-1', selected_section_ids: [] as string[], selection_mode: 'scheduled' } }));
vi.mock('../api/client', async () => ({ ...await vi.importActual('../api/client'), api: mockApi }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth }));

const dashboard = {
  deck: { id: 'deck-1', title: 'Latin' }, due_count: 25, reviewed_today: 10, learned_count: 60, mastered_count: 20,
  streak: 3, total_count: 100, progress_percent: 60, difficult: [],
  weekly_activity: [{ date: '2026-12-28', count: 4, today: false }, { date: '2026-12-29', count: 10, today: true }],
};
function setup(changes = {}) {
  mockApi.mockResolvedValue({ ...dashboard, ...changes });
  return render(<I18nProvider><MemoryRouter><DashboardPage /></MemoryRouter></I18nProvider>);
}

describe('dashboard', () => {
  beforeEach(() => { Object.assign(auth.user, { role: 'user', selected_section_ids: [], selection_mode: 'scheduled' }); });

  it('starts the due cards directly and shows today’s goal and the deck progress', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: '25 cards' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start learning' })).toHaveAttribute('href', '/lernen?start=1');
    expect(screen.getByText('10 of 25')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /last seven days: .*4.*10/ })).toBeInTheDocument();
    for (const [label, value] of [['Mastered', '20'], ['In progress', '40'], ['New', '40']]) {
      expect(screen.getByText(label!).nextElementSibling).toHaveTextContent(value!);
    }
  });

  it('names the remembered sections and does not limit due cards to mistakes', async () => {
    Object.assign(auth.user, { selected_section_ids: ['a', 'b'], selection_mode: 'mistakes' });
    setup();
    expect(await screen.findByRole('heading', { name: 'Latin' })).toBeInTheDocument();
    expect(screen.getByText('2 sections')).toBeInTheDocument();
    expect(screen.queryByText('25 cards')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start learning' })).toHaveAttribute('href', '/lernen?start=1&selection=scheduled');
  });

  it('opens the session settings when nothing is due', async () => {
    setup({ due_count: 0 });
    expect(await screen.findByRole('heading', { name: 'Done for today' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start learning' })).toHaveAttribute('href', '/lernen');
  });

  it.each([['admin', true], ['user', false]])('offers the admin area without a deck to %s: %s', async (role, offered) => {
    auth.user.role = role;
    setup({ deck: null });
    expect(await screen.findByRole('heading', { name: 'No published decks yet' })).toBeInTheDocument();
    expect(Boolean(screen.queryByRole('link', { name: 'Open admin area' }))).toBe(offered);
  });
});
