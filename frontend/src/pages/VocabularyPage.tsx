import { ArrowDown, ArrowUp, BookOpen, Heart, LayoutGrid, List, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { CardMetadata } from '../components/CardMetadata';
import { Field, SearchField, Select } from '../components/Controls';
import { DeckSelect } from '../components/DeckSelect';
import { Dialog } from '../components/Dialog';
import { PageHeader } from '../components/Headers';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/Stages';
import { decksPath, learnPath, resolveDeck } from '../lib/learningMode';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/messages';
import { metadataFields, metadataValue } from '../lib/vocabularyMetadata';
import type { Card, CardPage, CardStatus, Deck, Difficulty, Section } from '../types';

const filters: Array<{ value: 'all' | CardStatus | 'favorites'; label: MessageKey }> = [
  { value: 'all', label: 'cards.filterAll' },
  { value: 'new', label: 'cards.statusNew' },
  { value: 'learning', label: 'cards.statusLearning' },
  { value: 'familiar', label: 'cards.statusFamiliar' },
  { value: 'mastered', label: 'cards.statusMastered' },
  { value: 'difficult', label: 'cards.statusDifficult' },
  { value: 'favorites', label: 'cards.favorites' },
];
const sortKeys = ['original', 'front', 'back', 'gender', 'part_of_speech', 'additional_info', 'additional_info_2', 'section', 'difficulty', 'status'] as const;
type SortKey = typeof sortKeys[number];
const difficultyOptions: Difficulty[] = ['auto', 'easy', 'normal', 'hard'];
const emptyPage: CardPage = { items: [], page: 1, page_size: 36, total: 0, pages: 1 };

export function VocabularyPage({ specialVerbs = false }: { specialVerbs?: boolean }) {
  const { user } = useAuth();
  const { number, t } = useI18n();
  const [params, setParams] = useSearchParams();
  const decks = useResource(() => api<Deck[]>(decksPath(specialVerbs)));
  const requestedDeck = params.get('deck');
  const remembered = specialVerbs ? user?.selected_verb_deck_id : user?.selected_deck_id;
  const deck = resolveDeck(decks.data ?? [], requestedDeck, remembered);
  const deckId = deck?.id ?? '';
  const sectionId = params.get('section') ?? '';
  const query = params.get('q') ?? '';
  const filter = filters.some(({ value }) => value === params.get('state')) ? params.get('state')! : 'all';
  const requestedPage = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const sortBy = sortKeys.includes(params.get('sort') as SortKey) ? params.get('sort') as SortKey : 'original';
  const sortDirection = params.get('order') === 'desc' ? 'desc' : 'asc';
  const view = params.get('view') === 'list' ? 'list' : 'grid';
  const [selected, setSelected] = useState<Card | null>(null);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState<string[]>([]);
  const pending = useRef(new Set<string>());
  const results = useRef<HTMLDivElement>(null);
  const closeDialog = () => setSelected(null);
  const sections = useResource(() => deckId ? api<Section[]>(`/sections?deck_id=${deckId}`) : Promise.resolve([]), deckId);
  const search = new URLSearchParams({ deck_id: deckId, page: String(page), page_size: '36', state: filter, sort_by: sortBy, sort_direction: sortDirection });
  if (query.trim()) search.set('q', query.trim());
  if (sectionId) search.set('section_id', sectionId);
  const cards = useResource(() => deckId ? api<CardPage>(`/cards?${search}`) : Promise.resolve(emptyPage), search.toString());
  const data = cards.data;

  function updateParams(changes: Record<string, string | null>, resetPage = true) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (resetPage) next.delete('page');
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value); else next.delete(key);
      }
      return next;
    }, { replace: true });
  }

  function updateCard(id: string, changes: Partial<Card>) {
    cards.setData((current) => current ? { ...current, items: current.items.map((card) => card.id === id ? { ...card, ...changes } : card) } : current);
    setSelected((current) => current?.id === id ? { ...current, ...changes } : current);
  }

  async function saveCardPreference(card: Card, difficulty?: Difficulty) {
    if (pending.current.has(card.id)) return;
    pending.current.add(card.id); setSaving([...pending.current]); setActionError('');
    const favorite = !card.favorite;
    try {
      if (difficulty !== undefined) {
        await api(`/cards/${card.id}/difficulty`, { method: 'PUT', body: JSON.stringify({ difficulty }) });
        updateCard(card.id, { difficulty });
      } else {
        await api(`/favorites/${card.id}`, { method: favorite ? 'PUT' : 'DELETE' });
        updateCard(card.id, { favorite });
      }
      cards.reload();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t('common.genericError'));
    } finally {
      pending.current.delete(card.id); setSaving([...pending.current]);
    }
  }

  function changePage(value: number) {
    updateParams({ page: String(value) }, false);
    results.current?.scrollIntoView?.({ block: 'start' });
  }

  function difficultySelect(card: Card) {
    return <Select compact aria-label={t('cards.difficultyFor', { card: card.front_text })} value={card.difficulty ?? 'auto'}
      disabled={saving.includes(card.id)} onChange={(event) => void saveCardPreference(card, event.target.value as Difficulty)}>
      {difficultyOptions.map((value) => <option key={value} value={value}>{t(`cards.difficulty.${value}`)}</option>)}
    </Select>;
  }

  function favoriteButton(card: Card) {
    return <button type="button" className={card.favorite ? 'icon-button plain favorite active' : 'icon-button plain favorite'} disabled={saving.includes(card.id)}
      onClick={() => void saveCardPreference(card)} aria-label={t(card.favorite ? 'cards.removeFavorite' : 'cards.addFavorite', { card: card.front_text })}>
      <Heart fill={card.favorite ? 'currentColor' : 'none'} />
    </button>;
  }

  function sortLabel(key: SortKey) {
    if (key === 'front') return deck?.front_label ?? '';
    if (key === 'back') return deck?.back_label ?? '';
    const metadata = metadataFields.find(({ key: field }) => field === key);
    return metadata ? t(metadata.label) : t(`cards.sort.${key}` as MessageKey);
  }

  function columnHeader(key: SortKey) {
    const active = sortBy === key;
    return <th key={key} scope="col" aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => updateParams({ sort: key, order: active && sortDirection === 'asc' ? 'desc' : 'asc' })}>{sortLabel(key)}{active && (sortDirection === 'asc' ? <ArrowUp /> : <ArrowDown />)}</button></th>;
  }

  if (decks.loading) return <PageLoading />;
  if (!decks.data) return <PageError message={decks.error} retry={decks.reload} />;
  if (!deck) return <main className="page-wrap">
    {!specialVerbs && <PageHeader title={t('cards.title')} />}
    <EmptyState icon={BookOpen} title={t(specialVerbs ? 'verbs.empty' : 'cards.noDeck')} />
  </main>;

  const filtered = Boolean(query || sectionId || filter !== 'all');
  const reset = () => updateParams({ q: null, state: null, section: null });
  // Columns without any value only push the useful ones out of view.
  const columns = sortKeys.filter((key) => {
    const field = metadataFields.find((metadata) => metadata.key === key);
    return key !== 'original' && (!field || key === sortBy || data?.items.some((card) => metadataValue(card.metadata, field.key)));
  });

  function cell(card: Card, key: SortKey) {
    if (key === 'back') return <td key={key} lang={deck?.back_language}>{card.back_text}</td>;
    if (key === 'section') return <td key={key}>{card.section_title}</td>;
    if (key === 'difficulty') return <td key={key}>{difficultySelect(card)}</td>;
    if (key === 'status') return <td key={key}><StatusBadge status={card.status} /></td>;
    const field = metadataFields.find((metadata) => metadata.key === key);
    return field && <td key={key}>{metadataValue(card.metadata, field.key)}</td>;
  }

  return <main className="page-wrap">
    {!specialVerbs && <PageHeader title={t('cards.title')} />}
    <section className="catalog-controls panel">
      <SearchField value={query} onChange={(value) => updateParams({ q: value })} label={t('cards.searchLabel')}
        placeholder={t('cards.searchPlaceholder', { front: deck.front_label, back: deck.back_label })} />
      <DeckSelect decks={decks.data} value={deck.id} label={t('cards.chooseDeck')} onChange={(id) => {
        setSelected(null);
        updateParams({ deck: id, section: null });
      }} />
      <Select aria-label={t('cards.filterSection')} value={sectionId} onChange={(event) => updateParams({ section: event.target.value })}>
        <option value="">{t('common.allSections')}</option>
        {sections.data?.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
      </Select>
      <div className="chips" role="group" aria-label={t('cards.sort.status')}>
        {filters.map((item) => <button type="button" key={item.value} aria-pressed={filter === item.value} onClick={() => updateParams({ state: item.value })}>{t(item.label)}</button>)}
      </div>
    </section>

    {sections.error && <PageError message={sections.error} retry={sections.reload} />}
    {actionError && !selected && <p className="form-error" role="alert">{actionError}</p>}

    <div className="catalog-toolbar" ref={results}>
      <div className="catalog-count">
        <span role="status">{data && t(data.total === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(data.total) })}</span>
        {filtered && Boolean(data?.items.length) && <button type="button" className="text-link" onClick={reset}>{t('cards.resetFilters')}</button>}
      </div>
      <div className="catalog-sort">
        <Select compact aria-label={t('cards.sortBy')} value={sortBy} onChange={(event) => updateParams({ sort: event.target.value })}>
          {sortKeys.map((key) => <option key={key} value={key}>{sortLabel(key)}</option>)}
        </Select>
        <button type="button" className="icon-button" aria-label={`${t('cards.sortDirection')}: ${t(sortDirection === 'asc' ? 'cards.ascending' : 'cards.descending')}`}
          onClick={() => updateParams({ order: sortDirection === 'asc' ? 'desc' : null })}>{sortDirection === 'asc' ? <ArrowUp /> : <ArrowDown />}</button>
      </div>
      <div className="segmented" role="group" aria-label={t('cards.view')}>
        <button type="button" aria-label={t('cards.viewGrid')} aria-pressed={view === 'grid'} onClick={() => updateParams({ view: null }, false)}><LayoutGrid /></button>
        <button type="button" aria-label={t('cards.viewList')} aria-pressed={view === 'list'} onClick={() => updateParams({ view: 'list' }, false)}><List /></button>
      </div>
    </div>

    {cards.error ? <PageError message={cards.error} retry={cards.reload} /> : !data ? <PageLoading /> : <div className="catalog-results" aria-busy={cards.loading}>
      {data.items.length === 0 ? <EmptyState icon={BookOpen} title={t('cards.noneFound')}>
        {filtered && <button type="button" className="button secondary" onClick={reset}>{t('cards.resetFilters')}</button>}
      </EmptyState> : view === 'list' ? <div className="table-scroll panel" role="region" aria-label={t('cards.viewList')} tabIndex={0}>
        <table className="vocabulary-table">
          <thead><tr>{columns.map(columnHeader)}<th scope="col">{t('cards.favorites')}</th></tr></thead>
          <tbody>{data.items.map((card) => <tr key={card.id}>
            <th scope="row"><button type="button" className="word-detail-link word" lang={deck.front_language} onClick={() => setSelected(card)}>{card.front_text}</button></th>
            {columns.filter((key) => key !== 'front').map((key) => cell(card, key))}
            <td>{favoriteButton(card)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="vocabulary-grid">{data.items.map((card) => <article key={card.id} className="vocabulary-card panel">
        <div className="card-meta"><span>{card.section_title}</span><StatusBadge status={card.status} />{favoriteButton(card)}</div>
        <div className="vocabulary-card-body">
          <h2><button type="button" className="card-open word" lang={deck.front_language} onClick={() => setSelected(card)}>{card.front_text}</button></h2>
          <p lang={deck.back_language}>{card.back_text}</p>
        </div>
      </article>)}</div>}
      <Pagination page={page} pages={data.pages} disabled={cards.loading} onChange={changePage} />
    </div>}

    {selected && <Dialog className="card-dialog" labelledBy="card-title" onClose={closeDialog}>
      <div className="card-meta">
        <span>{selected.section_title}</span>
        <StatusBadge status={selected.status} />
        {favoriteButton(selected)}
        <button type="button" data-autofocus className="icon-button plain" onClick={closeDialog} aria-label={t('common.close')}><X /></button>
      </div>
      <div className="card-dialog-body">
        <h2 id="card-title" className="word" lang={deck.front_language}>{selected.front_text}</h2>
        <p className="card-translation" lang={deck.back_language}>{selected.back_text}</p>
        <CardMetadata metadata={selected.metadata} />
        <Field label={t('cards.difficulty')} hint={t('cards.difficultyHint')}>{difficultySelect(selected)}</Field>
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        <div className="dialog-actions">
          <Link className="button primary" to={`${learnPath(specialVerbs)}?deck=${deck.id}${selected.section_id ? `&section=${selected.section_id}` : ''}`}>{t('cards.studySection')}</Link>
        </div>
      </div>
    </Dialog>}
  </main>;
}
