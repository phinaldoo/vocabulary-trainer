import { Check, X } from 'lucide-react';
import { useI18n } from '../i18n';

type Props = { notice: string; error?: string; onDismissError?(): void };

/** Feedback that stays in view on long pages, wherever the action was taken. */
export function Toast({ notice, error, onDismissError }: Props) {
  const { t } = useI18n();
  return <div className="toast-region">
    {error && <div className="toast error">
      <span role="alert">{error}</span>
      <button type="button" className="icon-button plain" aria-label={t('common.close')} onClick={onDismissError}><X /></button>
    </div>}
    {/* The live region stays mounted, so new messages are announced. */}
    <div role="status">{notice && <span className="toast"><Check aria-hidden="true" />{notice}</span>}</div>
  </div>;
}
