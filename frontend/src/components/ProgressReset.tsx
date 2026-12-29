import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import { useI18n } from '../i18n';
import type { Deck } from '../types';
import { Field, PasswordField, Select } from './Controls';
import { Dialog } from './Dialog';

export function ProgressReset({ decks, defaultDeckId }: { decks: Deck[]; defaultDeckId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [deckId, setDeckId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const close = () => {
    if (inFlight.current) return;
    setOpen(false); setPassword(''); setConfirmed(false); setError('');
  };
  const scope = decks.find((deck) => deck.id === deckId)?.title ?? t('reset.allDecks');

  async function reset(event: FormEvent) {
    event.preventDefault();
    if (!confirmed || !password || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      await api('/account/progress/reset', {
        method: 'POST', body: JSON.stringify({ deck_id: deckId || null, password, confirm: true }),
      });
      setSuccess(t('reset.success', { scope }));
      setOpen(false); setPassword(''); setConfirmed(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('common.genericError'));
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  return <>
    <button type="button" className="button secondary" onClick={() => { setDeckId(defaultDeckId); setSuccess(''); setOpen(true); }}>{t('reset.open')}</button>
    {success && <p className="reset-status" role="status">{success}</p>}
    {open && <Dialog labelledBy="reset-title" describedBy="reset-description" onClose={close}>
      <h2 id="reset-title">{t('reset.title')}</h2>
      <p id="reset-description">{t('reset.description')}</p>
      <form className="field-stack" onSubmit={reset}>
        <Field label={t('reset.scope')}>
          <Select data-autofocus value={deckId} disabled={busy} onChange={(event) => { setDeckId(event.target.value); setConfirmed(false); }}>
            <option value="">{t('reset.allDecks')}</option>
            {decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
          </Select>
        </Field>
        <PasswordField label={t('settings.confirmPassword')} autoComplete="current-password" required disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} />
        <label className="checkbox-field"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} /><span>{t('reset.confirm', { scope })}</span></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={close}>{t('common.cancel')}</button>
          <button className="button danger" disabled={!password || !confirmed || busy}>{t(busy ? 'reset.busy' : 'reset.submit')}</button>
        </div>
      </form>
    </Dialog>}
  </>;
}
