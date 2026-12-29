import { LogOut, Trash2 } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { Field, PasswordField, Select } from '../components/Controls';
import { Dialog } from '../components/Dialog';
import { PageHeader, PanelHeader } from '../components/Headers';
import { ProgressReset } from '../components/ProgressReset';
import { ThemeSelect } from '../components/ThemeSelect';
import { Toast } from '../components/Toast';
import { cardCountOptions, isSpecialVerbDeck } from '../lib/learningMode';
import { useI18n } from '../i18n';
import { languageNames, supportedLanguages } from '../i18n/locale';
import type { Deck, Direction, InputMode, Section, SelectionMode, UiLanguage, User } from '../types';

export function SettingsPage() {
  const { user, updateUser, clearUser, logout } = useAuth();
  const { language, number, setLanguage, t } = useI18n();
  const allDecks = useResource(() => api<Deck[]>('/decks?kind=all'));
  const vocabularyDecks = useMemo(() => allDecks.data?.filter((deck) => !isSpecialVerbDeck(deck)) ?? null, [allDecks.data]);
  const decks = { ...allDecks, data: vocabularyDecks };
  const [dailyGoal, setDailyGoal] = useState(user?.daily_goal ?? 12);
  const [direction, setDirection] = useState<Direction>(user?.direction ?? 'forward');
  const [inputMode, setInputMode] = useState<InputMode>(user?.input_mode ?? 'typing');
  const [selectionMode, setSelectionMode] = useState<SelectionMode>(user?.selection_mode ?? 'scheduled');
  const [interfaceLanguage, setInterfaceLanguage] = useState<UiLanguage>(user?.language ?? language);
  const [deckId, setDeckId] = useState(user?.selected_deck_id ?? '');
  const [sectionId, setSectionId] = useState(user?.selected_section_ids && user.selected_section_ids.length > 1 ? 'multiple' : user?.selected_section_id ?? '');
  const sections = useResource(() => deckId ? api<Section[]>(`/sections?deck_id=${deckId}`) : Promise.resolve([]), deckId);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const saveQueue = useRef(Promise.resolve());
  const saveVersion = useRef(0);
  const [error, setError] = useState('');
  const [profileName, setProfileName] = useState(user?.display_name ?? '');
  const [profileEmail, setProfileEmail] = useState(user?.email ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const closeDelete = () => { setConfirmDelete(false); setPassword(''); setDeleteError(''); };

  useEffect(() => {
    if (decks.data && !decks.data.some((deck) => deck.id === deckId)) {
      setDeckId(decks.data[0]?.id ?? '');
      setSectionId('');
    }
  }, [deckId, decks.data]);

  useEffect(() => {
    if (!user) return;
    setProfileName(user.display_name);
    setProfileEmail(user.email);
  }, [user?.display_name, user?.email]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!user) return null;
  const selectedDeck = decks.data?.find((deck) => deck.id === deckId) ?? decks.data?.[0] ?? null;
  const profileChanged = profileName.trim() !== user.display_name
    || profileEmail.trim().toLowerCase() !== user.email;

  function save(changes: Partial<Pick<User, 'daily_goal' | 'direction' | 'input_mode' | 'selection_mode' | 'language' | 'selected_deck_id' | 'selected_section_id'>>) {
    const version = ++saveVersion.current;
    const body = JSON.stringify({
      daily_goal: dailyGoal,
      direction,
      input_mode: inputMode,
      selection_mode: selectionMode,
      language: interfaceLanguage,
      selected_deck_id: selectedDeck?.id ?? null,
      selected_section_id: sectionId === 'multiple' ? null : sectionId || null,
      selected_section_ids: 'selected_section_id' in changes
        ? (changes.selected_section_id ? [changes.selected_section_id] : [])
        : sectionId === 'multiple' ? user?.selected_section_ids : sectionId ? [sectionId] : [],
      ...changes,
    });
    setNotice(''); setError('');
    // Serialize writes so rapid changes cannot overwrite newer preferences.
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        const next = await api<User>('/account/settings', { method: 'PATCH', body });
        if (version === saveVersion.current) {
          updateUser(next);
          setNotice(t('common.saved'));
        }
      } catch (caught) {
        if (version === saveVersion.current) {
          setError(caught instanceof ApiError ? caught.message : t('settings.saveError'));
        }
      }
    });
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setProfileSaving(true); setNotice(''); setProfileError('');
    try {
      const next = await api<User>('/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ display_name: profileName, email: profileEmail }),
      });
      updateUser(next); setProfileName(next.display_name); setProfileEmail(next.email); setNotice(t('common.saved'));
    } catch (caught) { setProfileError(caught instanceof ApiError ? caught.message : t('settings.accountSaveError')); }
    finally { setProfileSaving(false); }
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setDeleteError('');
    try {
      await api('/account', { method: 'DELETE', body: JSON.stringify({ password }) });
      clearUser();
    } catch (caught) { setDeleteError(caught instanceof ApiError ? caught.message : t('settings.deleteError')); setSaving(false); }
  }

  return <main className="page-wrap">
    <PageHeader title={t('settings.title')} />
    <div className="settings-grid">
      <section className="panel panel-body">
        <PanelHeader title={t('settings.learning')} />
        <div className="field-stack">
          {selectedDeck && <>
            <Field label={t('settings.defaultDeck')}>
              <Select value={selectedDeck.id} onChange={(event) => { setDeckId(event.target.value); setSectionId(''); save({ selected_deck_id: event.target.value, selected_section_id: null }); }}>
                {decks.data?.map((deck) => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
              </Select>
            </Field>
            <Field label={t('settings.defaultSection')}>
              <Select value={sectionId} onChange={(event) => { setSectionId(event.target.value); save({ selected_section_id: event.target.value || null }); }}>
                <option value="">{t('common.allSections')}</option>
                {sectionId === 'multiple' && <option value="multiple" disabled>{sections.data?.filter((section) => user.selected_section_ids?.includes(section.id)).map((section) => section.title).join(', ') || t('learn.chooseSection')}</option>}
                {sections.data?.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
              </Select>
            </Field>
          </>}
          <Field label={t('settings.dailyGoal')}>
            <Select value={dailyGoal} onChange={(event) => { setDailyGoal(Number(event.target.value)); save({ daily_goal: Number(event.target.value) }); }}>
              {cardCountOptions(dailyGoal).map((value) => <option key={value} value={value}>{t(value === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(value) })}</option>)}
            </Select>
          </Field>
          <Field label={t('settings.direction')}>
            <Select value={direction} onChange={(event) => { setDirection(event.target.value as Direction); save({ direction: event.target.value as Direction }); }}>
              <option value="forward">{selectedDeck ? `${selectedDeck.front_label} → ${selectedDeck.back_label}` : t('settings.frontToBack')}</option>
              <option value="reverse">{selectedDeck ? `${selectedDeck.back_label} → ${selectedDeck.front_label}` : t('settings.backToFront')}</option>
              <option value="mixed">{t('settings.mixed')}</option>
            </Select>
          </Field>
          <Field label={t('learn.selectionMode')}>
            <Select value={selectionMode} onChange={(event) => { const next = event.target.value as SelectionMode; setSelectionMode(next); save({ selection_mode: next }); }}>
              {(['scheduled', 'random', 'adaptive', 'mistakes'] as const).map((value) => <option key={value} value={value}>{t(`learn.selection.${value}`)}</option>)}
            </Select>
          </Field>
          <fieldset>
            <legend className="field-label">{t('settings.defaultMode')}</legend>
            <div className="choice-cards">{(['typing', 'reveal'] as const).map((value) => (
              <label key={value} className={inputMode === value ? 'choice-card selected' : 'choice-card'}>
                {t(value === 'typing' ? 'settings.typeAnswer' : 'settings.revealCard')}
                <input type="radio" name="mode" checked={inputMode === value} onChange={() => { setInputMode(value); save({ input_mode: value }); }} />
              </label>
            ))}</div>
          </fieldset>
        </div>
      </section>

      <div className="settings-column">
        <section className="panel panel-body">
          <PanelHeader title={t('settings.general')} />
          <div className="field-stack">
            <ThemeSelect />
            <Field label={t('common.language')}>
              <Select value={interfaceLanguage} onChange={(event) => { const next = event.target.value as UiLanguage; setInterfaceLanguage(next); setLanguage(next); save({ language: next }); }}>
                {supportedLanguages.map((value) => <option key={value} value={value} lang={value}>{languageNames[value]}</option>)}
              </Select>
            </Field>
          </div>
        </section>

        <section className="panel panel-body">
          <PanelHeader title={t('settings.account')} />
          <form className="field-stack" onSubmit={saveProfile}>
            <Field label={t('settings.name')}><input type="text" autoComplete="name" minLength={2} maxLength={80} required value={profileName} onChange={(event) => setProfileName(event.target.value)} /></Field>
            <Field label={t('settings.email')}><input type="email" autoComplete="email" maxLength={320} required value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} /></Field>
            {profileError && <p className="form-error" role="alert">{profileError}</p>}
            <button className="button primary" disabled={profileSaving || !profileChanged}>{t(profileSaving ? 'common.saving' : 'settings.saveAccount')}</button>
          </form>
          <div className="account-actions">
            <button type="button" className="button secondary" onClick={() => void logout()}><LogOut /> {t('nav.logout')}</button>
            <ProgressReset decks={allDecks.data ?? []} defaultDeckId={selectedDeck?.id ?? ''} />
            <button type="button" className="button danger subtle" onClick={() => setConfirmDelete(true)}><Trash2 /> {t('settings.deleteAccount')}</button>
          </div>
        </section>
      </div>
    </div>

    <Toast notice={notice} error={error} onDismissError={() => setError('')} />
    {confirmDelete && <Dialog labelledBy="delete-title" describedBy="delete-description" onClose={closeDelete}>
      <h2 id="delete-title">{t('settings.deleteTitle')}</h2>
      <p id="delete-description">{t('settings.deleteDescription')}</p>
      <form className="field-stack" onSubmit={deleteAccount}>
        <PasswordField label={t('settings.confirmPassword')} data-autofocus autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={closeDelete}>{t('common.cancel')}</button>
          <button className="button danger" disabled={!password || saving}>{t(saving ? 'settings.deleting' : 'settings.deleteForever')}</button>
        </div>
      </form>
    </Dialog>}
  </main>;
}
