import { FileUp, Languages } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { Field, SearchField, Select } from '../components/Controls';
import { DeckSelect } from '../components/DeckSelect';
import { PanelHeader } from '../components/Headers';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { Pagination } from '../components/Pagination';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/messages';
import { isSpecialVerbDeck, resolveDeck } from '../lib/learningMode';
import type { CardPage, Deck, ImportResult, Section } from '../types';

type VerbRow = { line: number; infinitive: string; present: string; perfect: string; supine: string; meaning: string; conjugation: string; perfect_group: string };
type CsvPreview = { rows: VerbRow[]; errors: { line: number; code: string }[]; duplicate_count: number; section_count: number };
const columns = ['infinitive', 'present', 'perfect', 'supine', 'meaning'] as const;
const issueKeys: Record<string, MessageKey> = {
  columns: 'verbs.error.columns', required: 'verbs.error.required', length: 'verbs.error.length',
  heading: 'verbs.error.heading', duplicate: 'verbs.error.duplicate', syntax: 'verbs.error.syntax',
  empty: 'verbs.error.empty', too_large: 'verbs.error.tooLarge', too_many: 'verbs.error.tooMany',
  encoding: 'verbs.error.encoding', answer: 'verbs.error.answer',
};

function CsvImport({ onImported }: { onImported(deck: Deck): void }) {
  const { t, number } = useI18n();
  const [title, setTitle] = useState('');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function readFile(file?: File) {
    setPreview(null); setResult(null); setError(''); setCsv('');
    if (!file) return;
    if (file.size > 1_000_000) { setError(t('verbs.error.tooLarge')); return; }
    setBusy(true);
    try {
      const bytes = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder('windows-1252').decode(bytes); }
      const nextTitle = file.name.replace(/\.csv$/i, '').slice(0, 120).trim() || t('verbs.title');
      setTitle(nextTitle);
      const parsed = await api<CsvPreview>('/admin/special-verbs/preview', {
        method: 'POST', body: JSON.stringify({ title: nextTitle, csv_text: text }),
      });
      setCsv(text); setPreview(parsed);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('verbs.readError'));
    } finally { setBusy(false); }
  }

  async function importCsv() {
    if (!preview || preview.errors.length || !title.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const imported = await api<ImportResult>('/admin/special-verbs/import', {
        method: 'POST', body: JSON.stringify({ title: title.trim(), csv_text: csv }),
      });
      setResult(imported); setPreview(null); setCsv(''); onImported(imported.deck);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('common.genericError'));
    } finally { setBusy(false); }
  }

  return <section className="panel panel-body verb-import">
    <PanelHeader title={t('verbs.import')} />
    <Field label={t('verbs.file')} hintId="csv-format" hint={t('verbs.format')}>
      <input type="file" accept=".csv,text/csv" aria-describedby="csv-format" disabled={busy}
        onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = ''; }} />
    </Field>
    {busy && <span className="spinner small" role="status" aria-label={t('common.loading')} />}
    {error && <p className="form-error" role="alert">{error}</p>}
    {preview && preview.errors.length > 0 && <div className="form-error" role="alert">
      <strong>{t('verbs.fixErrors')}</strong>
      <ul>{preview.errors.map((issue, index) => <li key={index}>{t('verbs.line', { line: number(issue.line) })}: {t(issueKeys[issue.code] ?? 'verbs.error.answer')}</li>)}</ul>
    </div>}
    {preview && preview.errors.length === 0 && <>
      <Field label={t('admin.titleField')}><input value={title} maxLength={120} disabled={busy} onChange={(event) => setTitle(event.target.value)} /></Field>
      <p>
        {t('verbs.previewCount', { count: number(preview.rows.length), groups: number(preview.section_count) })}
        {preview.duplicate_count > 0 && <> · {t('verbs.duplicates', { count: number(preview.duplicate_count) })}</>}
      </p>
      <div className="table-scroll panel" role="region" aria-label={t('verbs.preview')} tabIndex={0}>
        <table className="verb-table">
          <caption>{t('verbs.preview')}</caption>
          <thead><tr>{columns.map((key) => <th scope="col" key={key}>{t(`verbs.${key}`)}</th>)}</tr></thead>
          <tbody>{preview.rows.slice(0, 10).map((row) => <tr key={row.line}>{columns.map((key) => <td key={key} lang={key === 'meaning' ? 'de' : 'la'}>{row[key]}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="actions"><button type="button" className="button primary" disabled={busy || !title.trim()} onClick={() => void importCsv()}><FileUp /> {t('verbs.publish')}</button></div>
    </>}
    {result && <p role="status">{t(result.unchanged ? 'verbs.alreadyImported' : 'verbs.imported', { count: number(result.deck.card_count) })} {result.deck.status !== 'published' && <Link className="inline-link" to="/admin">{t('verbs.unpublished')}</Link>}</p>}
  </section>;
}

function VerbCollection({ deck }: { deck: Deck }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [page, setPage] = useState(1);
  const sections = useResource(() => api<Section[]>(`/sections?deck_id=${deck.id}`), deck.id);
  const search = new URLSearchParams({ deck_id: deck.id, q: query, page: String(page), page_size: '50' });
  if (sectionId) search.set('section_id', sectionId);
  const cards = useResource(() => api<CardPage>(`/cards?${search}`), search.toString());
  const learn = new URLSearchParams({ deck: deck.id });
  if (sectionId) learn.set('section', sectionId);

  return <>
    <section className="panel panel-body verb-practice">
      <Field label={t('verbs.group')}>
        <Select value={sectionId} disabled={sections.loading || Boolean(sections.error)} onChange={(event) => { setSectionId(event.target.value); setPage(1); }}>
          <option value="">{t('common.allSections')}</option>
          {sections.data?.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
        </Select>
      </Field>
      {sections.error && <p className="form-error" role="alert">{sections.error} <button type="button" className="text-link" onClick={sections.reload}>{t('common.retry')}</button></p>}
      <div className="actions">
        <Link className="button primary" to={`/verben/lernen?${learn}&direction=forward`}>{t('verbs.forward')}</Link>
        <Link className="button secondary" to={`/verben/lernen?${learn}&direction=reverse`}>{t('verbs.reverse')}</Link>
        <Link className="button secondary" to={`/verben/lernen?${learn}&direction=mixed`}>{t('settings.mixed')}</Link>
      </div>
    </section>

    <div className="verb-search"><SearchField label={t('verbs.search')} maxLength={100} value={query} onChange={(value) => { setQuery(value); setPage(1); }} /></div>
    {cards.error ? <PageError message={cards.error} retry={cards.reload} /> : !cards.data ? <PageLoading /> : <div className="catalog-results" aria-busy={cards.loading}>
      {cards.data.items.length === 0 ? <EmptyState icon={Languages} title={t('verbs.noResults')} /> : <div className="table-scroll panel" role="region" aria-label={t('verbs.title')} tabIndex={0}>
        <table className="verb-table">
          <thead><tr>{columns.map((key) => <th scope="col" key={key}>{t(`verbs.${key}`)}</th>)}<th scope="col">{t('verbs.group')}</th></tr></thead>
          <tbody>{cards.data.items.map((card) => <tr key={card.id}>
            {[0, 1, 2, 3].map((form) => <td key={form} lang="la">{card.front_text.split(',')[form]}</td>)}
            <td lang="de">{card.back_text}</td>
            <td>{card.section_title}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <Pagination page={page} pages={cards.data.pages} disabled={cards.loading} onChange={setPage} />
    </div>}
  </>;
}

export function SpecialVerbsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const decks = useResource(() => api<Deck[]>('/decks?kind=special_verbs'));
  const collections = decks.data?.filter(isSpecialVerbDeck) ?? [];
  const selected = resolveDeck(collections, params.get('deck'), user?.selected_verb_deck_id);

  return <main className="page-wrap">
    {decks.loading ? <PageLoading />
      : decks.error ? <PageError message={decks.error} retry={decks.reload} />
        : !selected ? <EmptyState icon={Languages} title={t('verbs.empty')} />
          : <>
            {collections.length > 1 && <div className="page-header"><DeckSelect decks={collections} value={selected.id} onChange={(id) => setParams({ deck: id })} /></div>}
            <VerbCollection key={selected.id} deck={selected} />
          </>}
    {user?.role === 'admin' && <CsvImport onImported={(deck) => { decks.reload(); setParams({ deck: deck.id }, { replace: true }); }} />}
  </main>;
}
