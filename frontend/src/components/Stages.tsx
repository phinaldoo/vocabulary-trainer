import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/messages';
import type { CardStatus } from '../types';

export const statusLabels: Record<CardStatus, MessageKey> = {
  new: 'cards.statusNew', learning: 'cards.statusLearning', familiar: 'cards.statusFamiliar',
  mastered: 'cards.statusMastered', difficult: 'cards.statusDifficult',
};

export function StatusBadge({ status }: { status: CardStatus }) {
  const { t } = useI18n();
  return <em className={`badge status ${status}`}>
    {status !== 'difficult' && <><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /></>}
    {t(statusLabels[status])}
  </em>;
}

export type Stage = { stage: 'mastered' | 'familiar' | 'learning' | 'new'; label: string; value: number };

/** One bar for how a set of cards is distributed. The labelled values make the shades optional. */
export function Stages({ stages }: { stages: Stage[] }) {
  const { number } = useI18n();
  return <div className="stages">
    <div className="stages-bar" aria-hidden="true">
      {stages.filter(({ value }) => value > 0).map(({ stage, value }) => <span key={stage} className={`stage-${stage}`} style={{ flexGrow: value }} />)}
    </div>
    <dl>{stages.map(({ stage, label, value }) => <div key={stage}>
      <dt><i className={`stage-${stage}`} aria-hidden="true" />{label}</dt>
      <dd>{number(value)}</dd>
    </div>)}</dl>
  </div>;
}
