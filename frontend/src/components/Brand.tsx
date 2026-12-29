import { Link } from 'react-router-dom';
import { useI18n } from '../i18n';

export function Brand({ to = '/' }: { to?: string }) {
  const { t } = useI18n();
  return (
    <Link className="brand" to={to} aria-label={t('brand.home')}>
      <img className="brand-mark" src="/favicon.svg" alt="" />
      <span>Vocabulary Trainer</span>
    </Link>
  );
}
