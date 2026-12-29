import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n';

type Props = { page: number; pages: number; disabled?: boolean; onChange(page: number): void };

export function Pagination({ page, pages, disabled = false, onChange }: Props) {
  const { number, t } = useI18n();
  if (pages <= 1) return null;
  return <nav className="pagination" aria-label={t('cards.pagination')}>
    <button type="button" className="button secondary" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}><ArrowLeft /> {t('common.back')}</button>
    <span>{t('common.pageOf', { page: number(page), pages: number(pages) })}</span>
    <button type="button" className="button secondary" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>{t('common.next')} <ArrowRight /></button>
  </nav>;
}
