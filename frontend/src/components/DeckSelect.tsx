import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import type { Deck } from '../types';

type Props = {
  decks: Deck[];
  value: string;
  onChange(value: string): void;
  label?: string;
  showLanguages?: boolean;
  disabled?: boolean;
  onSavingChange?(saving: boolean): void;
};

export function DeckSelect({ decks, value, onChange, label, showLanguages, disabled, onSavingChange }: Props) {
  const { rememberDeck } = useAuth();
  const { t } = useI18n();
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function choose(id: string) {
    setSaving(id);
    onSavingChange?.(true);
    setError('');
    try {
      await rememberDeck(id);
      if (mounted.current) onChange(id);
    } catch (caught) {
      if (mounted.current) setError(caught instanceof ApiError ? caught.message : t('settings.saveError'));
    } finally {
      if (mounted.current) {
        setSaving('');
        onSavingChange?.(false);
      }
    }
  }

  return <div>
    <div className="select-wrap">
      <select aria-label={label ?? t('common.deck')} value={saving || value} disabled={disabled || Boolean(saving)}
        onChange={event => void choose(event.target.value)}>
        {decks.map(deck => <option key={deck.id} value={deck.id}>
          {deck.title}{showLanguages && ` · ${deck.front_label} → ${deck.back_label}`}
        </option>)}
      </select>
      <ChevronDown aria-hidden="true" />
    </div>
    {error && <span className="form-error" role="alert">{error}</span>}
  </div>;
}
