import { useI18n } from '../i18n';
import { useTheme } from '../theme/ThemeContext';
import type { ThemePreference } from '../theme/ThemeContext';
import { Field, Select } from './Controls';

export function ThemeSelect({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const { preference, setPreference } = useTheme();
  const select = <Select compact={compact} value={preference}
    aria-label={compact ? t('theme.appearance') : undefined}
    onChange={event => setPreference(event.target.value as ThemePreference)}>
    <option value="system">{t('theme.system')}</option>
    <option value="light">{t('theme.light')}</option>
    <option value="dark">{t('theme.dark')}</option>
  </Select>;
  if (compact) return <div className="theme-select compact">{select}</div>;
  return <Field label={t('theme.appearance')}>{select}</Field>;
}
