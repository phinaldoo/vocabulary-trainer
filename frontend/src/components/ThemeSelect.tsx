import { ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { useTheme } from '../theme/ThemeContext';
import type { ThemePreference } from '../theme/ThemeContext';

export function ThemeSelect({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const { preference, setPreference } = useTheme();
  return <label className={compact ? 'theme-select compact' : 'theme-select'}>
    <span className={compact ? 'sr-only' : undefined}>{t('theme.appearance')}</span>
    <div className="select-wrap">
      <select value={preference} onChange={event => setPreference(event.target.value as ThemePreference)}>
        <option value="system">{t('theme.system')}</option>
        <option value="light">{t('theme.light')}</option>
        <option value="dark">{t('theme.dark')}</option>
      </select>
      <ChevronDown aria-hidden="true" />
    </div>
  </label>;
}
