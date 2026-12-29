import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LearnPage } from './LearnPage';
import { ApiError } from '../api/client';
import { I18nProvider } from '../i18n';

const mockApi = vi.hoisted(() => vi.fn());
const mockRememberDeck = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockUpdateUser = vi.hoisted(() => vi.fn());
const mockPreference = vi.hoisted(() => ({ selection: 'scheduled', verbDeck: '', sections: [] as string[] }));

vi.mock('../api/client', async () => {
  const actual = await vi.importActual<typeof import('../api/client')>('../api/client');
  return { ...actual, api: mockApi };
});

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'lerner@example.test',
      display_name: 'Lerner',
      role: 'user',
      language: 'en',
      daily_goal: 12,
      direction: 'forward',
      input_mode: 'typing',
      selection_mode: mockPreference.selection,
      selected_deck_id: 'deck-1',
      selected_verb_deck_id: mockPreference.verbDeck,
      selected_section_id: null,
      selected_section_ids: mockPreference.sections,
      created_at: '2026-08-30T10:00:00Z',
    },
    refresh: vi.fn().mockResolvedValue(undefined),
    updateUser: mockUpdateUser,
    rememberDeck: mockRememberDeck,
  }),
}));

const deck = {
  id: 'deck-1', slug: 'synthetic-test', title: 'Synthetic test deck', description: null,
  front_label: 'Prompt', back_label: 'Answer', front_language: 'zxx', back_language: 'zxx',
  front_matcher: 'generic-v1', back_matcher: 'generic-v1', status: 'published', version: 1,
  license: null, attribution: null, sort_order: 1, section_count: 1, card_count: 1,
};

const section = {
  id: 'section-49', deck_id: 'deck-1', stable_key: 'generated', title: 'Generated samples',
  sort_order: 1, active: true, total: 1, learned: 0, mastered: 0, due: 0,
  progress_percent: 0,
};

const session = {
  id: 'session-1', deck_id: 'deck-1', deck_title: 'Synthetic test deck', section_id: 'section-49',
  section_title: 'Generated samples', front_label: 'Prompt', back_label: 'Answer',
  front_language: 'zxx', back_language: 'zxx', direction: 'forward', input_mode: 'reveal',
  total: 1, reviewed: 0, correct_reviewed: 0, complete: false,
  cards: [{
    item_id: 'item-1', card_id: 'word-1', section_id: 'section-49', section_title: 'Lektion 49',
    ordinal: 1, direction: 'forward', prompt: 'nuvexa-47', prompt_language: 'zxx',
    answer_language: 'zxx', metadata: { kind: 'synthetic' }, state_version: 0, is_new: true,
  }],
};

describe('Lernmodus', () => {
  beforeEach(() => {
    cleanup();
    mockApi.mockReset();
    mockUpdateUser.mockReset();
    mockPreference.selection = 'scheduled';
    mockPreference.sections = [];
    mockPreference.verbDeck = '';
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck]);
      if (path === '/sections?deck_id=deck-1') return Promise.resolve([section]);
      if (path === '/study-sessions' && options?.method === 'POST') return Promise.resolve(session);
      if (path === '/study-sessions/session-1') return Promise.resolve(session);
      if (path.endsWith('/reveal')) return Promise.resolve({ solution: 'qarilo-82' });
      throw new Error(`Unerwarteter API-Aufruf: ${path}`);
    });
  });

  it('keeps special verbs in their own mode without changing ordinary chapters or defaults', async () => {
    mockPreference.sections = ['section-49'];
    mockPreference.selection = 'adaptive';
    const verbDeck = { ...deck, id: 'verbs', title: 'Special verbs', front_matcher: 'latin-principal-parts-v1' };
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/decks?kind=all') return Promise.resolve([verbDeck, deck]);
      if (path === '/sections?deck_id=verbs') return Promise.resolve([{ ...section, id: 'verb-section', deck_id: 'verbs', title: 'u-Perfekt' }]);
      if (path === '/study-sessions' || path === '/study-sessions/session-1') return Promise.resolve({ ...session, kind: 'special_verbs', deck_id: 'verbs' });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/verben/lernen?deck=verbs&direction=reverse']}>
      <Link to="/lernen">Normal practice</Link>
      <Routes>
        <Route path="/lernen" element={<LearnPage key="ordinary" />} />
        <Route path="/verben/lernen" element={<LearnPage key="verbs" specialVerbs />} />
      </Routes>
    </MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('combobox', { name: 'Deck' })).toHaveValue('verbs');
    expect(screen.queryByRole('option', { name: /Synthetic test deck/ })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Card selection' })).toHaveValue('scheduled');
    await user.click(await screen.findByRole('button', { name: /u-Perfekt/ }));
    await user.click(screen.getByRole('button', { name: 'Start learning' }));
    await screen.findByRole('heading', { name: 'nuvexa-47' });
    expect(mockUpdateUser).toHaveBeenCalledWith(expect.objectContaining({ selected_deck_id: 'deck-1', selected_verb_deck_id: 'verbs' }));
    await user.click(screen.getByRole('link', { name: 'Normal practice' }));
    expect(await screen.findByRole('combobox', { name: 'Deck' })).toHaveValue('deck-1');
    expect(screen.queryByRole('option', { name: /Special verbs/ })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Generated samples/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Card selection' })).toHaveValue('adaptive');
    expect(screen.getByRole('combobox', { name: 'Question direction' })).toHaveValue('forward');
  });

  it.each([
    ['remembered', '', 'remembered'],
    ['remembered', '?deck=first', 'first'],
    ['archived', '', 'first'],
  ])('opens the available verb collection for preference %s and link %s', async (saved, query, expected) => {
    mockPreference.verbDeck = saved;
    const verbs = ['first', 'remembered'].map(id => ({ ...deck, id, front_matcher: 'latin-principal-parts-v1' }));
    mockApi.mockImplementation((path: string) => Promise.resolve(path === '/decks?kind=all' ? verbs : []));
    render(<I18nProvider><MemoryRouter initialEntries={[`/verben/lernen${query}`]}><LearnPage specialVerbs /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('combobox', { name: 'Deck' })).toHaveValue(expected);
  });

  it.each(['deck=verbs', 'session=session-1'])('redirects old verb links to the dedicated mode: %s', async (query) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck, { ...deck, id: 'verbs', front_matcher: 'latin-principal-parts-v1' }]);
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, kind: 'special_verbs' });
      return original(path, options);
    });
    function Destination() { return <output>{useLocation().pathname + useLocation().search}</output>; }
    render(<I18nProvider><MemoryRouter initialEntries={[`/lernen?${query}`]}><Routes>
      <Route path="/lernen" element={<LearnPage />} />
      <Route path="/verben/lernen" element={<Destination />} />
    </Routes></MemoryRouter></I18nProvider>);
    expect(await screen.findByText(`/verben/lernen?${query}`)).toBeInTheDocument();
  });

  it.each(['forward', 'reverse', 'mixed'])('uses the special-verb practice link direction: %s', async (direction) => {
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={[`/lernen?deck=deck-1&section=section-49&direction=${direction}`]}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('combobox', { name: 'Question direction' })).toHaveValue(direction);
    await user.click(screen.getByRole('button', { name: 'Start learning' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/study-sessions', expect.objectContaining({
      body: expect.stringContaining(`"direction":"${direction}"`),
    })));
  });

  it('inserts Spanish characters at the caret and replaces selected text without submitting', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({
        ...session, input_mode: 'typing', cards: [{ ...session.cards[0], answer_language: 'ES-MX' }],
      });
      if (path.endsWith('/check')) return Promise.resolve({
        correct: true, solution: '¡Qué año!', match_kind: 'omitted_accents',
      });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    const input = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Your answer' });
    expect(screen.getByRole('group', { name: 'Spanish characters' })).toHaveTextContent('áéíóúüñ¿¡');
    await user.type(input, 'Que ano!');
    input.setSelectionRange(5, 6);
    await user.click(screen.getByRole('button', { name: 'ñ' }));
    expect(input).toHaveValue('Que año!');
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(6);
    input.setSelectionRange(0, 0);
    await user.click(screen.getByRole('button', { name: '¡' }));
    expect(input).toHaveValue('¡Que año!');
    expect(input.selectionStart).toBe(1);
    expect(mockApi.mock.calls.some(([path]) => path.endsWith('/check'))).toBe(false);
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Accepted without accents')).toBeInTheDocument();
    expect(screen.getByText('¡Qué año!')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Spanish characters' })).not.toBeInTheDocument();
    expect(mockApi).toHaveBeenCalledWith('/study-sessions/session-1/check', expect.objectContaining({
      body: JSON.stringify({ item_id: 'item-1', answer: '¡Que año!' }),
    }));
  });

  it.each([
    { answer: 'gehen', solution: 'gehen, laufen (zu Fuß)', bold: ['gehen'] },
    { answer: '  GEHEN  ', solution: 'gehen, gehen lassen', bold: ['gehen', 'gehen'] },
    { answer: 'zu   Fuß', solution: 'gehen (zu Fuß)', bold: ['zu Fuß'] },
    { answer: 'a+b', solution: 'a+b; ab', bold: ['a+b'] },
    { answer: 'falsch', solution: 'gehen, laufen', bold: [] },
  ])('highlights only the entered text in the solution: $answer', async ({ answer, solution, bold }) => {
    const defaultImplementation = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
      if (path.endsWith('/check')) return Promise.resolve({ correct: bold.length > 0, solution, match_kind: null });
      return defaultImplementation(path, options);
    });
    const user = userEvent.setup();
    const { container } = render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.type(await screen.findByRole('textbox', { name: 'Your answer' }), answer);
    expect(screen.queryByRole('group', { name: 'Spanish characters' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check' }));
    await screen.findByRole('button', { name: /Next card/ });
    const displayedSolution = container.querySelector('.answer-result-copy span[lang]');
    expect(displayedSolution?.textContent).toBe(solution);
    expect(Array.from(displayedSolution!.querySelectorAll('b'), (element) => element.textContent)).toEqual(bold);
  });

  it.each([
    ['', 'all'],
    ['&cardFilter=new', 'unknown'],
  ])('opens mistake practice for the completed session with filter %s', async (query, filter) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path === '/study-sessions/session-1'
      ? Promise.resolve({ ...session, reviewed: 1, correct_reviewed: 0, complete: true, cards: [] })
      : original(path, options));
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={[`/lernen?session=session-1${query}`]}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.click(await screen.findByRole('button', { name: 'Repeat mistakes' }));
    expect(await screen.findByRole('combobox', { name: 'Card selection' })).toHaveValue('mistakes');
    expect(screen.getByRole('combobox', { name: 'Filter by learning progress' })).toHaveValue(filter);
    expect(screen.getByRole('button', { name: /Generated samples/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts right away with the saved settings when linked from the dashboard', async () => {
    mockPreference.sections = ['section-49', 'removed-section'];
    mockPreference.selection = 'adaptive';
    render(<StrictMode><I18nProvider><MemoryRouter initialEntries={['/lernen?start=1']}><LearnPage /></MemoryRouter></I18nProvider></StrictMode>);
    expect(await screen.findByRole('heading', { name: 'nuvexa-47' })).toBeInTheDocument();
    const calls = mockApi.mock.calls.filter(([path]) => path === '/study-sessions');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0]![1]?.body))).toMatchObject({
      deck_id: 'deck-1', section_ids: ['section-49'], input_mode: 'typing', selection_mode: 'adaptive', limit: 12,
    });
  });

  it('falls back to the session settings when the direct start fails', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path === '/study-sessions'
      ? Promise.reject(new ApiError('No cards here', 404)) : original(path, options));
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?start=1']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('alert')).toHaveTextContent('No cards here');
    expect(screen.getByRole('button', { name: 'Start learning' })).toBeEnabled();
    expect(mockApi.mock.calls.filter(([path]) => path === '/study-sessions')).toHaveLength(1);
  });

  it.each([
    [true, 'Good', 2],
    [false, 'Again', 0],
  ])('marks the rating that Next card will save (correct: %s)', async (correct, label, rating) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
      if (path.endsWith('/check')) return Promise.resolve({ correct, solution: 'qarilo-82', match_kind: null });
      if (path.endsWith('/reviews')) return Promise.resolve({ ok: true, reviewed: 1, correct_reviewed: Number(correct), total: 1, complete: true });
      return original(path, options);
    });
    const user = userEvent.setup();
    const { container } = render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.type(await screen.findByRole('textbox'), 'my attempt{Enter}');
    const next = await screen.findByRole('button', { name: 'Next card' });
    expect(container.querySelector('.rating-grid .suggested')).toHaveTextContent(label);
    expect(Boolean(screen.queryByText('my attempt'))).toBe(!correct);
    await user.click(next);
    const heading = await screen.findByRole('heading', { name: 'Session complete' });
    expect(heading).toHaveFocus();
    expect(screen.getByText(`${Number(correct)} of 1 known`)).toBeInTheDocument();
    const call = mockApi.mock.calls.find(([path]) => path.endsWith('/reviews'));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ response: { type: 'typing', answer: 'my attempt', rating } });
  });

  it('explains when there are no mistakes in the selected scope', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path === '/study-sessions/session-1'
      ? Promise.resolve({ ...session, selection_mode: 'mistakes', total: 0, complete: true, cards: [] })
      : original(path, options));
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('heading', { name: 'No mistakes to repeat' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Repeat mistakes' })).not.toBeInTheDocument();
  });

  it('restores the saved random preference and sends it when starting', async () => {
    mockPreference.selection = 'random';
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('combobox', { name: 'Card selection' })).toHaveValue('random');
    await user.click(await screen.findByRole('button', { name: /Start learning/ }));
    await waitFor(() => expect(mockUpdateUser).toHaveBeenCalledWith(expect.objectContaining({ selection_mode: 'random' })));
  });

  it('allows a scheduled link to override a saved random preference', async () => {
    mockPreference.selection = 'random';
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?selection=scheduled']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('combobox', { name: 'Card selection' })).toHaveValue('scheduled');
  });

  it.each([
    ['unknown', { skip_known: true, new_only: false, selection_mode: 'mistakes' }],
    ['new', { skip_known: false, new_only: true, selection_mode: 'scheduled' }],
  ])('sends and preserves the %s card filter', async (value, expected) => {
    const user = userEvent.setup();
    const startRequests = () => mockApi.mock.calls
      .filter(([path]) => path === '/study-sessions')
      .map(([, options]) => JSON.parse(String(options.body)));
    const filterName = 'Filter by learning progress';
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1&section=section-49&selection=mistakes']}><LearnPage /></MemoryRouter></I18nProvider>);
    const filter = await screen.findByRole('combobox', { name: filterName });
    expect(filter).toHaveValue('all');
    await user.selectOptions(filter, value);
    expect(screen.getByRole('combobox', { name: 'Card selection' })).toHaveValue(expected.selection_mode);
    await user.click(screen.getByRole('button', { name: 'Start learning' }));
    expect(startRequests()).toEqual([expect.objectContaining({
      section_ids: ['section-49'], ...expected,
    })]);

    await user.click(await screen.findByRole('button', { name: 'Leave study session' }));
    const restored = await screen.findByRole('combobox', { name: filterName });
    expect(restored).toHaveValue(value);
    await user.selectOptions(restored, 'all');
    await user.click(screen.getByRole('button', { name: 'Start learning' }));
    expect(startRequests().at(-1)).toMatchObject({ skip_known: false, new_only: false });
  });

  it.each(['random', 'adaptive'] as const)('starts %s practice across all sections', async (selectionMode) => {
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1&section=section-49']}><LearnPage /></MemoryRouter></I18nProvider>);
    await screen.findByRole('button', { name: /All sections/ });
    await user.click(screen.getByRole('button', { name: /All sections/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Card selection' }), selectionMode);
    await user.click(screen.getByRole('button', { name: /Start learning/ }));
    await screen.findByRole('heading', { name: 'nuvexa-47' });
    const call = mockApi.mock.calls.find(([path]) => path === '/study-sessions');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      deck_id: 'deck-1', section_id: null, selection_mode: selectionMode,
    });
  });

  it('toggles multiple sections, retains hidden selections, and starts their union', async () => {
    // Search only appears once the list is too long to scan.
    const fillers = Array.from({ length: 7 }, (_, index) => ({ ...section, id: `filler-${index}`, title: `Filler ${index}` }));
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path === '/sections?deck_id=deck-1'
      ? Promise.resolve([section, { ...section, id: 'section-50', title: 'More samples' }, ...fillers])
      : original(path, options));
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.click(await screen.findByRole('button', { name: /Generated samples/ }));
    await user.type(screen.getByPlaceholderText(/Search sections/), 'More');
    expect(screen.queryByRole('button', { name: /Generated samples/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /More samples/ }));
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('button', { name: /Generated samples/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /More samples/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /All sections/ })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: /Start learning/ }));
    await screen.findByRole('heading', { name: 'nuvexa-47' });
    const call = mockApi.mock.calls.find(([path]) => path === '/study-sessions');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ section_id: null, section_ids: ['section-49', 'section-50'] });
    expect(mockUpdateUser).toHaveBeenCalledWith(expect.objectContaining({ selected_section_ids: ['section-49', 'section-50'] }));
  });

  it('restores repeated section links and resets to all when the last section is deselected', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path === '/sections?deck_id=deck-1'
      ? Promise.resolve([section, { ...section, id: 'section-50', title: 'More samples' }])
      : original(path, options));
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1&section=section-49&section=section-50']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('button', { name: /Generated samples/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /More samples/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Generated samples/ }));
    expect(screen.getByRole('button', { name: /More samples/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /More samples/ }));
    expect(screen.getByRole('button', { name: /All sections/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores multiple sections after a completed session', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/sections?deck_id=deck-1') return Promise.resolve([section, { ...section, id: 'section-50', title: 'More samples' }]);
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, section_id: null, section_ids: ['section-49', 'section-50'], section_titles: ['Generated samples', 'More samples'], complete: true, cards: [] });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.click(await screen.findByRole('button', { name: /New session/ }));
    expect(await screen.findByRole('button', { name: /Generated samples/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /More samples/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([100, 250, 500])('starts a %i-card session', async count => {
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter><LearnPage /></MemoryRouter></I18nProvider>);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Number of cards' }), String(count));
    await user.click(screen.getByRole('button', { name: 'Start learning' }));
    const request = mockApi.mock.calls.find(([path]) => path === '/study-sessions');
    expect(JSON.parse(request?.[1].body)).toMatchObject({ limit: count });
  });

  it('clears selected sections when switching decks', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck, { ...deck, id: 'deck-2', title: 'Second deck' }]);
      if (path === '/sections?deck_id=deck-2') return Promise.resolve([{ ...section, deck_id: 'deck-2', id: 'section-60', title: 'Other section' }]);
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1&section=section-49']}><LearnPage /></MemoryRouter></I18nProvider>);
    await screen.findByRole('button', { name: /Generated samples/ });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Deck' }), 'deck-2');
    expect(mockRememberDeck).toHaveBeenCalledWith('deck-2');
    await screen.findByRole('button', { name: /Other section/ });
    expect(screen.getByRole('button', { name: /All sections/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Start learning/ }));
    await screen.findByRole('heading', { name: 'nuvexa-47' });
    const call = mockApi.mock.calls.find(([path]) => path === '/study-sessions');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ deck_id: 'deck-2', section_ids: [] });
  });

  it('keeps adaptive selection when starting another session', async () => {
    mockApi.mockImplementation((path: string) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck]);
      if (path === '/sections?deck_id=deck-1') return Promise.resolve([section]);
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, selection_mode: 'adaptive', complete: true, cards: [] });
      throw new Error(`Unexpected API call: ${path}`);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.click(await screen.findByRole('button', { name: /New session/ }));
    expect(await screen.findByRole('combobox', { name: 'Card selection' })).toHaveValue('adaptive');
  });

  it('bindet Deck und Abschnitt an die Session und zeigt die Lösung erst nach dem Wenden', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider><MemoryRouter initialEntries={['/lernen?deck=deck-1&section=section-49']}>
        <LearnPage />
      </MemoryRouter></I18nProvider>,
    );

    await screen.findByRole('heading', { name: 'Learn' });
    await user.click(screen.getByRole('button', { name: /Reveal the card/ }));
    await user.click(screen.getByRole('button', { name: /Start learning/ }));

    await screen.findByRole('heading', { name: 'nuvexa-47' });
    expect(screen.queryByText('qarilo-82')).not.toBeInTheDocument();

    const startCall = mockApi.mock.calls.find(([path]) => path === '/study-sessions');
    expect(JSON.parse(String(startCall?.[1]?.body))).toMatchObject({
      deck_id: 'deck-1',
      section_id: 'section-49',
      input_mode: 'reveal',
      direction: 'forward',
    });
    expect(mockUpdateUser).toHaveBeenCalledWith(expect.objectContaining({
      selected_deck_id: 'deck-1',
      selected_verb_deck_id: mockPreference.verbDeck,
      selected_section_id: 'section-49',
      input_mode: 'reveal',
      direction: 'forward',
    }));

    await user.click(screen.getByRole('button', { name: /Reveal card/ }));
    expect(await screen.findByText('qarilo-82')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Did not know/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Knew it/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('button', { name: /know|knew/i })).toHaveLength(2));
  });

  it.each([
    ['ArrowLeft', false], ['ArrowRight', true],
  ] as const)('uses Tab to reveal and %s to record a self-assessment', async (key, known) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path.endsWith('/reviews')
      ? Promise.resolve({ reviewed: 1, correct_reviewed: Number(known), complete: true })
      : original(path, options));
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByRole('button', { name: 'Turn card over' })).toHaveFocus();
    await user.keyboard(`{${key}}`);
    expect(mockApi.mock.calls.some(([path]) => path.endsWith('/reviews'))).toBe(false);
    await user.tab();
    expect(await screen.findByRole('heading', { name: 'qarilo-82' })).toBeVisible();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Did not know' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Knew it' })).toHaveFocus();
    await user.keyboard(`{${key}}`);
    await screen.findByRole('button', { name: /New session/ });
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(reviews[0]![1].body).response).toEqual({ type: 'self_assessment', known });
  });

  it.each(['Space', 'Enter', 'button', 'card'] as const)('keeps ratings unfocused after revealing with %s, so repeated Space cannot grade', async trigger => {
    const user = userEvent.setup();
    render(<StrictMode><I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider></StrictMode>);
    const card = await screen.findByRole('button', { name: 'Turn card over' });
    card.setPointerCapture = vi.fn();
    if (trigger === 'button') await user.click(screen.getByRole('button', { name: 'Reveal card' }));
    else if (trigger === 'card') await user.click(card);
    else await user.keyboard(`[${trigger}]`);
    await screen.findByRole('heading', { name: 'qarilo-82' });
    expect(card).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Did not know' })).not.toHaveFocus();
    await user.keyboard('[Space][Space][Space][Space]');
    expect(screen.getByRole('heading', { name: 'qarilo-82' })).toBeVisible();
    expect(mockApi.mock.calls.filter(([path]) => path.endsWith('/reveal'))).toHaveLength(1);
    expect(mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'))).toHaveLength(0);
    // Ratings remain reachable through deliberate keyboard navigation.
    await user.tab();
    expect(screen.getByRole('button', { name: 'Did not know' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(card).toHaveFocus();
  });

  it('restores safe card focus after delayed reveals, failed ratings, and the next card', async () => {
    let resolveReveal!: (value: unknown) => void;
    let rejectReview!: (reason: Error) => void;
    let resolveReview!: (value: unknown) => void;
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, total: 2,
        cards: [...session.cards, { ...session.cards[0], item_id: 'item-2', prompt: 'next-word' }],
      });
      if (path.endsWith('/reveal')) return new Promise(resolve => { resolveReveal = resolve; });
      if (path.endsWith('/reviews')) return new Promise((resolve, reject) => { resolveReview = resolve; rejectReview = reject; });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<StrictMode><I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider></StrictMode>);
    const card = await screen.findByRole('button', { name: 'Turn card over' });
    await user.keyboard('[Space]');
    expect(card).toBeDisabled();
    await user.keyboard('[Space][Space]');
    await act(async () => resolveReveal({ solution: 'qarilo-82' }));
    expect(card).toHaveFocus();
    await user.keyboard('[ArrowRight]');
    await act(async () => rejectReview(new Error('Temporary network error')));
    expect(card).toHaveFocus();
    await user.keyboard('[Space][Space]');
    expect(mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'))).toHaveLength(1);
    await user.keyboard('[ArrowRight]');
    await act(async () => resolveReview({ reviewed: 1, correct_reviewed: 1, complete: false }));
    expect(screen.getByRole('heading', { name: 'next-word' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Turn card over' })).toHaveFocus();
  });

  it.each([-90, 90])('rates only a deliberate horizontal swipe on the revealed side (%i px)', async dx => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => path.endsWith('/reviews')
      ? Promise.resolve({ reviewed: 1, correct_reviewed: Number(dx > 0), complete: true })
      : original(path, options));
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    const card = await screen.findByRole('button', { name: 'Turn card over' });
    card.setPointerCapture = vi.fn(); // jsdom does not implement pointer capture.
    async function drag(x: number, y: number) {
      await user.pointer([
        { keys: '[MouseLeft>]', target: card, coords: { x: 150, y: 150 } },
        { target: card, coords: { x: 150 + x, y: 150 + y } },
        { keys: '[/MouseLeft]' },
      ]);
    }
    await drag(dx, 0);
    expect(screen.queryByRole('heading', { name: 'qarilo-82' })).toBeNull();
    await user.click(card);
    await screen.findByRole('heading', { name: 'qarilo-82' });
    await user.click(card);
    expect(screen.queryByRole('heading', { name: 'qarilo-82' })).toBeNull();
    await user.click(card);
    await drag(25, 1);
    await drag(10, 95);
    expect(screen.getByRole('heading', { name: 'qarilo-82' })).toBeVisible();
    expect(mockApi.mock.calls.some(([path]) => path.endsWith('/reviews'))).toBe(false);
    expect(mockApi.mock.calls.filter(([path]) => path.endsWith('/reveal'))).toHaveLength(1);
    await drag(dx, 4);
    await screen.findByRole('button', { name: /New session/ });
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(reviews[0]![1].body).response).toEqual({ type: 'self_assessment', known: dx > 0 });
  });

  it.each(['typing', 'reveal'])('shows every metadata field in %s mode', async (mode) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: mode,
        cards: [{ ...session.cards[0], metadata: { gender: 'f.', part_of_speech: 'noun', additional_info: 'Note one', additional_info_2: 'Note two' } }],
      });
      return original(path, options);
    });
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    expect(await screen.findByText('Note two')).toBeInTheDocument();
    expect(screen.getByText('Gender')).toBeInTheDocument();
    expect(screen.getByText('Part of speech')).toBeInTheDocument();
    expect(screen.getByText('Additional information')).toBeInTheDocument();
    expect(screen.getByText('Additional information 2')).toBeInTheDocument();
  });

  it('accepts a rejected answer explicitly and includes it in completion accuracy', async () => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
      if (path.endsWith('/check')) return Promise.resolve({ correct: false, solution: 'qarilo-82', match_kind: null });
      if (path.endsWith('/reviews')) return Promise.resolve({ reviewed: 1, correct_reviewed: 1, complete: true });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.type(await screen.findByRole('textbox'), 'valid alternative{Enter}');
    await user.click(await screen.findByRole('button', { name: 'My answer was correct' }));
    expect(await screen.findByText('100%')).toBeInTheDocument();
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(String(reviews[0]?.[1]?.body)).response).toEqual({
      type: 'typing', answer: 'valid alternative', rating: 2, accept_as_correct: true,
    });
  });

  it('keeps focus across delayed checks, failed saves, and consecutive cards in StrictMode', async () => {
    let resolveCheck!: (value: unknown) => void;
    let rejectReview!: (reason: Error) => void;
    let resolveReview!: (value: unknown) => void;
    let attempts = 0;
    mockApi.mockImplementation((path: string) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck]);
      if (path === '/study-sessions/session-1') return Promise.resolve({
        ...session, input_mode: 'typing', total: 3,
        cards: [1, 2, 3].map((i) => ({ ...session.cards[0], item_id: `item-${i}`, prompt: `word-${i}` })),
      });
      if (path.endsWith('/check')) return new Promise((resolve) => { resolveCheck = resolve; });
      if (path.endsWith('/reviews')) {
        attempts += 1;
        return new Promise((resolve, reject) => { resolveReview = resolve; rejectReview = reject; });
      }
      throw new Error(path);
    });
    const user = userEvent.setup();
    render(<StrictMode><I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider></StrictMode>);
    expect(await screen.findByRole('textbox')).toHaveFocus();
    for (let i = 1; i <= 2; i += 1) {
      await user.keyboard(`answer-${i}{Enter}`);
      expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
      await act(async () => resolveCheck({ correct: true, solution: 'answer', match_kind: 'exact' }));
      expect(screen.getByRole('button', { name: /Next card/ })).toHaveFocus();
      await user.keyboard('{Enter}');
      if (attempts === 1) {
        await act(async () => rejectReview(new Error('Temporary network error')));
        expect(screen.getByRole('button', { name: /Next card/ })).toHaveFocus();
        await user.keyboard('{Enter}');
      }
      await act(async () => resolveReview({ reviewed: i, correct_reviewed: i, complete: false }));
      expect(screen.getByRole('heading', { name: `word-${i + 1}` })).toBeInTheDocument();
      expect(screen.getByRole('textbox')).toHaveFocus();
      expect(screen.getByRole('textbox')).toHaveValue('');
    }
  });

  it.each([true, false])('advances with Enter after checking an answer (correct: %s)', async (correct) => {
    const typingSession = {
      ...session, input_mode: 'typing', total: 2,
      cards: [session.cards[0], { ...session.cards[0], item_id: 'item-2', prompt: 'next-word' }],
    };
    mockApi.mockImplementation((path: string) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck]);
      if (path === '/study-sessions/session-1') return Promise.resolve(typingSession);
      if (path.endsWith('/check')) return Promise.resolve({ correct, solution: 'qarilo-82', match_kind: null });
      if (path.endsWith('/reviews')) return Promise.resolve({ reviewed: 1, correct_reviewed: Number(correct), complete: false });
      throw new Error(`Unexpected API call: ${path}`);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    const input = await screen.findByRole('textbox');
    await user.type(input, 'qarilo-82{Enter}');
    const next = await screen.findByRole('button', { name: /Next card/ });
    await waitFor(() => expect(next).toHaveFocus());
    expect(mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'))).toHaveLength(0);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: 'next-word' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
    expect(screen.getByRole('textbox')).toHaveValue('');
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(String(reviews[0]?.[1]?.body))).toMatchObject({
      item_id: 'item-1', response: { type: 'typing', answer: 'qarilo-82', rating: correct ? 2 : 0 },
    });
  });

  it.each(['1', '2', '3', '4'])('uses rating shortcut %s while Next card has focus', async (key) => {
    const original = mockApi.getMockImplementation()!;
    mockApi.mockImplementation((path: string, options?: RequestInit) => {
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
      if (path.endsWith('/check')) return Promise.resolve({ correct: true, solution: 'qarilo-82' });
      if (path.endsWith('/reviews')) return Promise.resolve({ reviewed: 1, correct_reviewed: 1, complete: true });
      return original(path, options);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.type(await screen.findByRole('textbox'), 'qarilo-82{Enter}');
    expect(await screen.findByRole('button', { name: 'Next card' })).toHaveFocus();
    await user.keyboard(key);
    expect(await screen.findByRole('button', { name: 'New session' })).toBeInTheDocument();
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(String(reviews[0]?.[1]?.body)).response.rating).toBe(Number(key) - 1);
  });

  it.each(['Enter', 'click'] as const)('finishes the last card using %s without choosing difficulty', async (action) => {
    mockApi.mockImplementation((path: string) => {
      if (path === '/decks?kind=all') return Promise.resolve([deck]);
      if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
      if (path.endsWith('/check')) return Promise.resolve({ correct: true, solution: 'qarilo-82', match_kind: 'exact' });
      if (path.endsWith('/reviews')) return Promise.resolve({ reviewed: 1, correct_reviewed: 1, complete: true });
      throw new Error(`Unexpected API call: ${path}`);
    });
    const user = userEvent.setup();
    render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
    await user.type(await screen.findByRole('textbox'), 'qarilo-82{Enter}');
    const next = await screen.findByRole('button', { name: /Next card/ });
    await waitFor(() => expect(next).toHaveFocus());
    if (action === 'click') await user.click(next);
    else {
      screen.getByRole('button', { name: /Hard/ }).focus();
      await user.keyboard('{Enter}');
    }
    expect(await screen.findByRole('button', { name: /New session/ })).toBeInTheDocument();
    const reviews = mockApi.mock.calls.filter(([path]) => path.endsWith('/reviews'));
    expect(reviews).toHaveLength(1);
    expect(JSON.parse(String(reviews[0]?.[1]?.body)).response.rating).toBe(2);
  });

  it('verwirft eine geladene Session, wenn die Session-ID aus der URL entfernt wird', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}>
        <Link to="/lernen">Neue Konfiguration</Link>
        <LearnPage />
      </MemoryRouter></I18nProvider>,
    );

    await screen.findByRole('heading', { name: 'nuvexa-47' });
    await user.click(screen.getByRole('link', { name: 'Neue Konfiguration' }));

    expect(await screen.findByRole('heading', { name: 'Learn' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'nuvexa-47' })).not.toBeInTheDocument();
  });
});


it('shows missing meanings after checking an incomplete typed answer', async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === '/decks?kind=all') return Promise.resolve([deck]);
    if (path === '/study-sessions/session-1') return Promise.resolve({ ...session, input_mode: 'typing' });
    if (path.endsWith('/check')) return Promise.resolve({
      correct: false, solution: 'funkeln (bei Nacht), schimmern',
      match_kind: null, missing_meanings: ['schimmern'],
    });
    throw new Error(`Unexpected API call: ${path}`);
  });
  const user = userEvent.setup();
  render(<I18nProvider><MemoryRouter initialEntries={['/lernen?session=session-1']}><LearnPage /></MemoryRouter></I18nProvider>);
  await user.type(await screen.findByRole('textbox'), 'funkeln');
  await user.click(screen.getByRole('button', { name: /Check/ }));
  expect(await screen.findByText('Not yet complete')).toBeInTheDocument();
  expect(screen.getByText('Missing meanings:')).toBeInTheDocument();
  expect(screen.getByText('schimmern')).toBeInTheDocument();
});
