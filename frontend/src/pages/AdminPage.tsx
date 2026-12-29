import { extraMetadata, metadataFields, metadataValues, type MetadataValues } from '../lib/vocabularyMetadata';
import { Archive, FileUp, Layers, Pencil, Plus } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { Field, SearchField, Select } from '../components/Controls';
import { PageHeader, PanelHeader } from '../components/Headers';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { Pagination } from '../components/Pagination';
import { Toast } from '../components/Toast';
import type {
  AdminUser,
  AdminUserPage,
  Card,
  CardPage,
  Deck,
  DeckStatus,
  ImportResult,
  MatcherProfile,
  Section,
} from '../types';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/messages';
import { initials } from '../lib/initials';

type DeckForm = {
  slug: string;
  title: string;
  description: string;
  front_label: string;
  back_label: string;
  front_language: string;
  back_language: string;
  front_matcher: MatcherProfile;
  back_matcher: MatcherProfile;
  license: string;
  attribution: string;
};

const emptyDeck: DeckForm = {
  slug: '', title: '', description: '', front_label: '', back_label: '',
  front_language: '', back_language: '', front_matcher: 'generic-v1',
  back_matcher: 'generic-v1', license: '', attribution: '',
};

type CardForm = {
  stable_key: string;
  section_id: string;
  sort_order: number;
  front_text: string;
  back_text: string;
  front_answers: string;
  back_answers: string;
  metadata: string;
  details: MetadataValues;
  active: boolean;
};

const emptyCard: CardForm = {
  stable_key: '', section_id: '', sort_order: 1, front_text: '', back_text: '',
  front_answers: '', back_answers: '', metadata: '{}', details: metadataValues({}), active: true,
};

function nullable(value: string) {
  return value.trim() || null;
}

function aliases(value: string) {
  return value.split('\n').map((entry) => entry.trim()).filter(Boolean);
}

function deckPayload(form: DeckForm, includeSlug: boolean) {
  return {
    ...(includeSlug ? { slug: form.slug } : {}),
    title: form.title,
    description: nullable(form.description),
    front_label: form.front_label,
    back_label: form.back_label,
    front_language: form.front_language,
    back_language: form.back_language,
    front_matcher: form.front_matcher,
    back_matcher: form.back_matcher,
    license: nullable(form.license),
    attribution: nullable(form.attribution),
  };
}

export function AdminPage() {
  const { user } = useAuth();
  const { date, language, number, t } = useI18n();
  const decks = useResource(() => api<Deck[]>('/admin/decks'));
  const [userPage, setUserPage] = useState(1);
  const [userQuery, setUserQuery] = useState('');
  const [promotingUserId, setPromotingUserId] = useState<string | null>(null);
  const [promotedUserIds, setPromotedUserIds] = useState<Record<string, true>>({});
  const users = useResource(
    () => api<AdminUserPage>(`/admin/users?page=${userPage}&page_size=25&q=${encodeURIComponent(userQuery)}`),
    `${userPage}:${userQuery}`,
  );
  const [selectedDeckId, setSelectedDeckId] = useState('');
  const [deckForm, setDeckForm] = useState<DeckForm>(emptyDeck);
  const [newDeckForm, setNewDeckForm] = useState<DeckForm>(emptyDeck);
  const [showCreateDeck, setShowCreateDeck] = useState(false);
  const [sectionEdit, setSectionEdit] = useState<Section | null>(null);
  const [sectionFormOpen, setSectionFormOpen] = useState(false);
  const [sectionKey, setSectionKey] = useState('');
  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionOrder, setSectionOrder] = useState(1);
  const [cardEdit, setCardEdit] = useState<Card | null>(null);
  const [cardFormOpen, setCardFormOpen] = useState(false);
  const [cardForm, setCardForm] = useState<CardForm>(emptyCard);
  const [cardPage, setCardPage] = useState(1);
  const [cardQuery, setCardQuery] = useState('');
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [importProblems, setImportProblems] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState('');
  const selectedDeck = decks.data?.find((deck) => deck.id === selectedDeckId) ?? decks.data?.[0] ?? null;
  const sections = useResource(
    () => selectedDeck ? api<Section[]>(`/admin/decks/${selectedDeck.id}/sections`) : Promise.resolve([]),
    selectedDeck?.id ?? 'none',
  );
  const cards = useResource(
    () => selectedDeck
      ? api<CardPage>(`/admin/decks/${selectedDeck.id}/cards?page=${cardPage}&page_size=50&q=${encodeURIComponent(cardQuery)}`)
      : Promise.resolve({ items: [], page: 1, page_size: 50, total: 0, pages: 1 }),
    `${selectedDeck?.id ?? 'none'}:${cardPage}:${cardQuery}`,
  );

  useEffect(() => {
    if (!selectedDeckId && decks.data?.[0]) setSelectedDeckId(decks.data[0].id);
  }, [decks.data, selectedDeckId]);

  useEffect(() => {
    if (!selectedDeck) return;
    setDeckForm({
      slug: selectedDeck.slug,
      title: selectedDeck.title,
      description: selectedDeck.description ?? '',
      front_label: selectedDeck.front_label,
      back_label: selectedDeck.back_label,
      front_language: selectedDeck.front_language,
      back_language: selectedDeck.back_language,
      front_matcher: selectedDeck.front_matcher,
      back_matcher: selectedDeck.back_matcher,
      license: selectedDeck.license ?? '',
      attribution: selectedDeck.attribution ?? '',
    });
    setCardEdit(null);
    setCardForm(emptyCard);
  }, [selectedDeck]);

  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  if (decks.loading && !decks.data) return <PageLoading />;
  if (!decks.data) return <PageError message={decks.error} retry={() => void decks.reload()} />;

  function showMessage(message: string) {
    setNotice(message); setError(''); window.setTimeout(() => setNotice(''), 3500);
  }

  function handleError(caught: unknown, fallback: string) {
    setError(caught instanceof ApiError ? caught.message : fallback); setNotice('');
  }

  async function promoteUser(account: AdminUser) {
    setPromotingUserId(account.id); setError('');
    try {
      const promoted = await api<AdminUser>(`/admin/users/${account.id}/promote`, {
        method: 'POST',
      });
      setPromotedUserIds((current) => ({ ...current, [promoted.id]: true }));
      users.reload();
      showMessage(t('admin.userPromoted', { name: promoted.display_name }));
    } catch (caught) {
      handleError(caught, t('admin.userPromoteError'));
    } finally {
      setPromotingUserId(null);
    }
  }

  async function createDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const created = await api<Deck>('/admin/decks', { method: 'POST', body: JSON.stringify(deckPayload(newDeckForm, true)) });
      setShowCreateDeck(false); setSelectedDeckId(created.id); await decks.reload(); showMessage(t('admin.deckCreated'));
    } catch (caught) { handleError(caught, t('admin.deckCreateError')); }
    finally { setBusy(false); }
  }

  async function saveDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedDeck) return; setBusy(true); setError('');
    try {
      await api(`/admin/decks/${selectedDeck.id}`, { method: 'PATCH', body: JSON.stringify(deckPayload(deckForm, false)) });
      await decks.reload(); showMessage(t('admin.deckSaved'));
    } catch (caught) { handleError(caught, t('admin.deckSaveError')); }
    finally { setBusy(false); }
  }

  async function setStatus(status: DeckStatus) {
    if (!selectedDeck) return; setBusy(true); setError('');
    try {
      await api(`/admin/decks/${selectedDeck.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await decks.reload(); showMessage(status === 'published' ? t('admin.deckPublished') : t('admin.statusChanged'));
    } catch (caught) { handleError(caught, t('admin.statusError')); }
    finally { setBusy(false); }
  }

  function editSection(section?: Section) {
    setSectionFormOpen(true);
    setSectionEdit(section ?? null);
    setSectionKey(section?.stable_key ?? '');
    setSectionTitle(section?.title ?? '');
    setSectionOrder(section?.sort_order ?? ((sections.data?.length ?? 0) + 1));
  }

  async function saveSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedDeck) return; setBusy(true); setError('');
    try {
      if (sectionEdit) {
        await api(`/admin/decks/${selectedDeck.id}/sections/${sectionEdit.id}`, { method: 'PATCH', body: JSON.stringify({ title: sectionTitle, sort_order: sectionOrder, active: sectionEdit.active }) });
      } else {
        await api(`/admin/decks/${selectedDeck.id}/sections`, { method: 'POST', body: JSON.stringify({ stable_key: sectionKey, title: sectionTitle, sort_order: sectionOrder }) });
      }
      setSectionFormOpen(false); setSectionEdit(null); setSectionKey(''); setSectionTitle('');
      await Promise.all([sections.reload(), decks.reload()]); showMessage(t('admin.sectionSaved'));
    } catch (caught) { handleError(caught, t('admin.sectionSaveError')); }
    finally { setBusy(false); }
  }

  function editCard(card?: Card) {
    setCardFormOpen(true);
    setCardEdit(card ?? null);
    setCardForm(card ? {
      stable_key: card.stable_key,
      section_id: card.section_id ?? '',
      sort_order: card.sort_order,
      front_text: card.front_text,
      back_text: card.back_text,
      front_answers: card.front_answers.join('\n'),
      back_answers: card.back_answers.join('\n'),
      metadata: JSON.stringify(extraMetadata(card.metadata), null, 2),
      details: metadataValues(card.metadata),
      active: card.active,
    } : { ...emptyCard, sort_order: (cards.data?.total ?? 0) + 1, section_id: sections.data?.[0]?.id ?? '' });
  }

  async function saveCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedDeck) return; setBusy(true); setError('');
    try {
      const parsedMetadata = JSON.parse(cardForm.metadata) as unknown;
      if (!parsedMetadata || Array.isArray(parsedMetadata) || typeof parsedMetadata !== 'object') throw new Error('metadata');
      const body = {
        ...(!cardEdit ? { stable_key: cardForm.stable_key } : {}),
        section_id: cardForm.section_id || null,
        sort_order: cardForm.sort_order,
        front_text: cardForm.front_text,
        back_text: cardForm.back_text,
        front_answers: aliases(cardForm.front_answers),
        back_answers: aliases(cardForm.back_answers),
        metadata: {
          ...extraMetadata(parsedMetadata as Record<string, unknown>),
          ...Object.fromEntries(Object.entries(cardForm.details).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()])),
        },
        ...(cardEdit ? { active: cardForm.active } : {}),
      };
      const path = cardEdit ? `/admin/decks/${selectedDeck.id}/cards/${cardEdit.id}` : `/admin/decks/${selectedDeck.id}/cards`;
      await api(path, { method: cardEdit ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      setCardFormOpen(false); setCardEdit(null); setCardForm(emptyCard);
      await Promise.all([cards.reload(), decks.reload(), sections.reload()]); showMessage(t('admin.cardSaved'));
    } catch (caught) {
      if (caught instanceof SyntaxError || (caught instanceof Error && caught.message === 'metadata')) setError(t('admin.metadataError'));
      else handleError(caught, t('admin.cardSaveError'));
    } finally { setBusy(false); }
  }

  async function archiveCard(card: Card) {
    if (!selectedDeck) return; setBusy(true); setError('');
    try {
      await api(`/admin/decks/${selectedDeck.id}/cards/${card.id}`, { method: 'DELETE' });
      await Promise.all([cards.reload(), decks.reload(), sections.reload()]); showMessage(t('admin.cardArchived'));
    } catch (caught) { handleError(caught, t('admin.cardArchiveError')); }
    finally { setBusy(false); }
  }

  async function importDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setImportProblems([]);
    try {
      const manifest = JSON.parse(importText) as unknown;
      const result = await api<ImportResult>('/admin/import', { method: 'POST', body: JSON.stringify(manifest) });
      setImportText(''); setSelectedDeckId(result.deck.id); await decks.reload();
      showMessage(result.unchanged ? t('admin.importUnchanged') : t('admin.importResult', { created: number(result.created_cards), updated: number(result.updated_cards), archived: number(result.archived_cards) }));
    } catch (caught) {
      if (caught instanceof SyntaxError) setError(t('admin.importJsonError'));
      else if (caught instanceof ApiError && caught.details.length > 0) setImportProblems(caught.details);
      else handleError(caught, t('admin.importError'));
    } finally { setBusy(false); }
  }

  async function loadImportFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setError(t('admin.importSizeError')); return; }
    setImportProblems([]);
    setImportText(await file.text());
  }

  return <main className="page-wrap admin-page">
    <PageHeader title={t('admin.title')}>
      <button type="button" className="button primary" onClick={() => { setNewDeckForm(emptyDeck); setShowCreateDeck(true); }}><Plus /> {t('admin.newDeck')}</button>
    </PageHeader>
    <Toast notice={notice} error={error} onDismissError={() => setError('')} />

    {showCreateDeck && <section className="panel panel-body">
      <PanelHeader title={t('admin.newDeck')} />
      <EditorForm onSubmit={createDeck}>
        <DeckFields form={newDeckForm} setForm={setNewDeckForm} includeSlug />
        <div className="actions end">
          <button type="button" className="button secondary" onClick={() => setShowCreateDeck(false)}>{t('common.cancel')}</button>
          <button className="button primary" disabled={busy}>{t('admin.createDeck')}</button>
        </div>
      </EditorForm>
    </section>}

    <div className={decks.data.length ? 'admin-layout' : undefined}>
      {decks.data.length > 0 && <aside className="panel admin-deck-list">
        <header><h2>{t('admin.decks')}</h2><span>{number(decks.data.length)}</span></header>
        {decks.data.map((deck) => <button type="button" key={deck.id} className={selectedDeck?.id === deck.id ? 'selected' : undefined} aria-pressed={selectedDeck?.id === deck.id} onClick={() => { setSelectedDeckId(deck.id); setCardPage(1); }}>
          <span><strong>{deck.title}</strong><small>{deck.front_label} → {deck.back_label}</small></span>
          {deck.status !== 'published' && <span className="badge quiet">{t(deck.status === 'draft' ? 'admin.statusDraft' : 'admin.statusArchived')}</span>}
        </button>)}
      </aside>}

      <div className="admin-workspace">
        {!selectedDeck ? <EmptyState icon={Layers} title={t('admin.firstDeck')} /> : <>
          <section className="panel panel-body">
            <PanelHeader stacks title={selectedDeck.title} text={t('admin.versionCards', { version: number(selectedDeck.version), count: number(selectedDeck.card_count) })}>
              <div className="actions">
                {selectedDeck.status === 'published'
                  ? <button type="button" className="button secondary" disabled={busy} onClick={() => void setStatus('draft')}>{t('admin.makeDraft')}</button>
                  : <button type="button" className="button primary" disabled={busy} onClick={() => void setStatus('published')}>{t('admin.publish')}</button>}
                <button type="button" className="button secondary" disabled={busy} onClick={() => void setStatus('archived')}>{t('admin.archive')}</button>
              </div>
            </PanelHeader>
            <form className="admin-form" onSubmit={saveDeck}>
              <DeckFields form={deckForm} setForm={setDeckForm} />
              <button className="button primary" disabled={busy}>{t('admin.saveDeck')}</button>
            </form>
          </section>

          <section className="panel panel-body">
            <PanelHeader title={t('admin.sections')}>
              <button type="button" className="button secondary" onClick={() => editSection()}><Plus /> {t('admin.section')}</button>
            </PanelHeader>
            <div className="section-buttons">{sections.data?.map((section) => <button type="button" key={section.id} onClick={() => editSection(section)}>
              <span><strong>{section.title}</strong><small>{section.stable_key} · {t(section.total === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(section.total) })}</small></span>
              <Pencil aria-hidden="true" />
            </button>)}</div>
            {sectionFormOpen && <EditorForm key={sectionEdit?.id ?? 'new'} className="admin-subform section-form" onSubmit={saveSection}>
              <Field label={t('admin.id')}><input value={sectionKey} disabled={Boolean(sectionEdit)} onChange={(event) => setSectionKey(event.target.value)} required pattern="[A-Za-z0-9][A-Za-z0-9._:-]*" /></Field>
              <Field label={t('admin.titleField')}><input value={sectionTitle} onChange={(event) => setSectionTitle(event.target.value)} required /></Field>
              <Field label={t('admin.order')}><input type="number" min={1} value={sectionOrder} onChange={(event) => setSectionOrder(Number(event.target.value))} required /></Field>
              <div className="actions">
                <button type="button" className="button secondary" onClick={() => setSectionFormOpen(false)}>{t('common.cancel')}</button>
                <button className="button primary" disabled={busy}>{t('common.save')}</button>
              </div>
            </EditorForm>}
          </section>

          <section className="panel panel-body admin-cards">
            <PanelHeader title={t('nav.cardsShort')} text={cards.data && t(cards.data.total === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(cards.data.total) })}>
              <button type="button" className="button secondary" onClick={() => editCard()}><Plus /> {t('admin.card')}</button>
            </PanelHeader>
            {cardFormOpen && <CardEditor key={cardEdit?.id ?? 'new'} form={cardForm} setForm={setCardForm} editing={Boolean(cardEdit)} deck={selectedDeck} sections={sections.data ?? []} busy={busy} onSubmit={saveCard} onCancel={() => { setCardFormOpen(false); setCardEdit(null); }} />}
            <SearchField label={t('admin.searchCards')} value={cardQuery} onChange={(value) => { setCardQuery(value); setCardPage(1); }} />
            {cards.error ? <PageError message={cards.error} retry={cards.reload} /> : !cards.data ? <PageLoading /> : <>
              <div className="admin-rows catalog-results" aria-busy={cards.loading}>{cards.data.items.map((card) => <div key={card.id} className={card.active ? 'admin-row' : 'admin-row archived'}>
                <button type="button" onClick={() => editCard(card)}>
                  <span className="word" lang={selectedDeck.front_language}>{card.front_text}</span>
                  <small lang={selectedDeck.back_language}>{card.back_text}</small>
                  <em>{card.section_title}{!card.active && ` · ${t('common.archived')}`}</em>
                </button>
                {card.active && <button type="button" className="icon-button plain" disabled={busy} aria-label={t('admin.archiveCard', { card: card.front_text })} onClick={() => void archiveCard(card)}><Archive /></button>}
              </div>)}</div>
              <Pagination page={cardPage} pages={cards.data.pages} disabled={cards.loading} onChange={setCardPage} />
            </>}
          </section>
        </>}

        <section className="panel panel-body">
          <PanelHeader title={t('admin.importTitle')} />
          <form className="admin-form" onSubmit={importDeck}>
            <Field label={t('admin.jsonFile')}><input type="file" accept="application/json,.json" onChange={(event) => void loadImportFile(event.target.files?.[0])} /></Field>
            <Field label={t('admin.manifestPreview')}><textarea className="code" rows={9} spellCheck={false} value={importText} onChange={(event) => { setImportProblems([]); setImportText(event.target.value); }} placeholder='{"schemaVersion":1,"id":"..."}' /></Field>
            {importProblems.length > 0 && <div className="form-error" role="alert">
              <strong>{t('admin.importError')}</strong>
              <ul lang="en">{importProblems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
            </div>}
            <button className="button primary" disabled={busy || !importText.trim()}><FileUp /> {t('admin.validateImport')}</button>
          </form>
        </section>

        <section className="panel panel-body admin-users">
          <PanelHeader title={t('admin.users')}>{users.data && <span className="badge quiet">{number(users.data.total)}</span>}</PanelHeader>
          <SearchField label={t('admin.searchUsers')} value={userQuery} onChange={(value) => { setUserQuery(value); setUserPage(1); }} />
          {users.error ? <PageError message={users.error} retry={users.reload} /> : !users.data ? <PageLoading /> : users.data.items.length === 0 ? <p>{t('admin.noUsers')}</p> : <>
            <div className="admin-rows catalog-results" aria-busy={users.loading}>{users.data.items.map((account) => {
              const isAdmin = account.role === 'admin' || promotedUserIds[account.id];
              return <div key={account.id} className="admin-row user">
                <div className="admin-user">
                  <span className="avatar" aria-hidden="true">{initials(account.display_name, language)}</span>
                  <div>
                    <strong>{account.display_name}{account.id === user.id && <em>{t('admin.you')}</em>}</strong>
                    <small>{account.email} · {t('admin.joined', { date: date(account.created_at) })}</small>
                  </div>
                </div>
                <div className="actions">
                  {isAdmin ? <span className="badge">{t('settings.roleAdmin')}</span>
                    : <button type="button" className="button secondary" disabled={promotingUserId !== null} aria-label={t('admin.promoteUser', { name: account.display_name })} onClick={() => void promoteUser(account)}>{t('admin.promote')}</button>}
                </div>
              </div>;
            })}</div>
            <Pagination page={userPage} pages={users.data.pages} disabled={users.loading} onChange={setUserPage} />
          </>}
        </section>
      </div>
    </div>
  </main>;
}

/** Forms open away from the control that was used, so move the focus there. */
function EditorForm({ className = 'admin-form', onSubmit, children }: { className?: string; onSubmit(event: FormEvent<HTMLFormElement>): void; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.querySelector<HTMLElement>('input:enabled, textarea:enabled')?.focus(), []);
  return <form ref={form} className={className} onSubmit={onSubmit}>{children}</form>;
}

const matcherOptions: Array<{ value: MatcherProfile; label: MessageKey }> = [
  { value: 'generic-v1', label: 'admin.matcherGeneric' },
  { value: 'german-v1', label: 'admin.matcherGerman' },
  { value: 'latin-v1', label: 'admin.matcherLatin' },
  { value: 'latin-principal-parts-v1', label: 'verbs.matcher' },
];

function DeckFields({ form, setForm, includeSlug = false }: { form: DeckForm; setForm(value: DeckForm): void; includeSlug?: boolean }) {
  const { t } = useI18n();
  const field = (name: keyof DeckForm) => ({ value: form[name], onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [name]: event.target.value }) });
  const matchers = matcherOptions.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>);
  return <div className="field-grid">
    {includeSlug && <Field label={t('admin.deckId')}><input {...field('slug')} placeholder="english-german" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></Field>}
    <Field label={t('admin.titleField')} className={includeSlug ? undefined : 'wide'}><input {...field('title')} required /></Field>
    <Field label={t('admin.description')} className="wide"><textarea {...field('description')} rows={2} /></Field>
    <Field label={t('admin.frontLabel')}><input {...field('front_label')} placeholder="English" required /></Field>
    <Field label={t('admin.backLabel')}><input {...field('back_label')} placeholder="German" required /></Field>
    <Field label={t('admin.frontLanguage')}><input {...field('front_language')} placeholder="en" required /></Field>
    <Field label={t('admin.backLanguage')}><input {...field('back_language')} placeholder="de" required /></Field>
    <Field label={t('admin.frontMatcher')}><Select {...field('front_matcher')}>{matchers}</Select></Field>
    <Field label={t('admin.backMatcher')}><Select {...field('back_matcher')}>{matchers}</Select></Field>
    <Field label={t('admin.contentLicense')}><input {...field('license')} placeholder="CC0-1.0" /></Field>
    <Field label={t('admin.attribution')}><input {...field('attribution')} /></Field>
  </div>;
}

type CardEditorProps = {
  form: CardForm;
  setForm(value: CardForm): void;
  editing: boolean;
  deck: Deck;
  sections: Section[];
  busy: boolean;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  onCancel(): void;
};

function CardEditor({ form, setForm, editing, deck, sections, busy, onSubmit, onCancel }: CardEditorProps) {
  const { t } = useI18n();
  const field = (name: keyof CardForm) => ({ value: String(form[name]), onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [name]: event.target.value }) });
  return <EditorForm className="admin-form admin-subform" onSubmit={onSubmit}>
    <div className="field-grid">
      <Field label={t('admin.stableCardId')} className="wide"><input {...field('stable_key')} disabled={editing} required pattern="[A-Za-z0-9][A-Za-z0-9._:-]*" /></Field>
      <Field label={t('admin.section')}>
        <Select {...field('section_id')}>
          <option value="">{t('common.noSection')}</option>
          {sections.map((section) => <option value={section.id} key={section.id}>{section.title}</option>)}
        </Select>
      </Field>
      <Field label={t('admin.order')}><input type="number" min={1} value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} required /></Field>
      <Field label={deck.front_label}><textarea {...field('front_text')} rows={2} required /></Field>
      <Field label={deck.back_label}><textarea {...field('back_text')} rows={2} required /></Field>
      <Field label={t('admin.additionalAnswers', { side: deck.front_label })}><textarea {...field('front_answers')} rows={3} placeholder={t('admin.oneAlternativeLine')} /></Field>
      <Field label={t('admin.additionalAnswers', { side: deck.back_label })}><textarea {...field('back_answers')} rows={3} placeholder={t('admin.oneAlternativeLine')} /></Field>
      {metadataFields.map(({ key, label }) => <Field key={key} label={t(label)}>
        <textarea rows={key.startsWith('additional') ? 3 : 1} maxLength={2000} value={form.details[key]} onChange={(event) => setForm({ ...form, details: { ...form.details, [key]: event.target.value } })} />
      </Field>)}
      <Field label={t('metadata.extra')} className="wide"><textarea className="code" {...field('metadata')} rows={4} spellCheck={false} /></Field>
      {editing && <label className="checkbox-field wide"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /><span>{t('admin.cardActive')}</span></label>}
    </div>
    <div className="actions end">
      <button type="button" className="button secondary" onClick={onCancel}>{t('common.cancel')}</button>
      <button className="button primary" disabled={busy}>{t('admin.saveCard')}</button>
    </div>
  </EditorForm>;
}
