import { AlertCircle, RotateCcw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n';

export function PageLoading() {
  const { t } = useI18n();
  return (
    <div className="page-state" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{t('common.loading')}</p>
    </div>
  );
}

export function PageError({ message, retry }: { message: string; retry(): void }) {
  const { t } = useI18n();
  return (
    <div className="page-state" role="alert">
      <AlertCircle aria-hidden="true" />
      <h2>{t('common.loadErrorTitle')}</h2>
      <p>{message}</p>
      <button className="button secondary" type="button" onClick={retry}>
        <RotateCcw aria-hidden="true" /> {t('common.retry')}
      </button>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <section className="panel empty-state">
    <Icon aria-hidden="true" />
    <h2>{title}</h2>
    {children}
  </section>;
}
