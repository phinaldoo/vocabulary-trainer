import { ArrowRight, BarChart3 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { DeckSelect } from '../components/DeckSelect';
import { PageHeader, PanelHeader } from '../components/Headers';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { Stages } from '../components/Stages';
import type { Deck, Progress } from '../types';
import { decksPath, learnPath, resolveDeck } from '../lib/learningMode';
import { useI18n } from '../i18n';

function DeckProgress({ deck, specialVerbs }: { deck: Deck; specialVerbs: boolean }) {
  const { number, t } = useI18n();
  const resource = useResource(() => api<Progress>(`/progress?deck_id=${deck.id}`), deck.id);
  if (resource.loading) return <PageLoading />;
  if (!resource.data) return <PageError message={resource.error} retry={() => void resource.reload()} />;
  const data = resource.data;
  if (data.learned === 0) return <EmptyState icon={BarChart3} title={t('progress.notStarted')}>
    <Link className="button primary" to={`${learnPath(specialVerbs)}?deck=${deck.id}`}>{t('dashboard.start')} <ArrowRight /></Link>
  </EmptyState>;

  return <>
    <div className="dashboard-grid">
      <section className="panel panel-body">
        <PanelHeader title={t('progress.cardsProgress', { learned: number(data.learned), total: number(data.total) })} />
        <Stages stages={[
          { stage: 'mastered', label: t('cards.statusMastered'), value: data.secure },
          { stage: 'familiar', label: t('cards.statusFamiliar'), value: data.familiar },
          { stage: 'learning', label: t('cards.statusLearning'), value: data.learning },
          { stage: 'new', label: t('cards.statusNew'), value: data.total - data.learned },
        ]} />
      </section>
      <dl className="panel figure-pair">
        <div><dt>{t('progress.accuracy')}</dt><dd>{number(data.accuracy)}%<small>{t('progress.fromAnswers', { count: number(data.reviews) })}</small></dd></div>
        <div><dt>{t('dashboard.streak')}</dt><dd>{number(data.streak)}</dd></div>
      </dl>
    </div>
    {data.sections.length > 0 && <section className="panel panel-body">
      <PanelHeader title={t('admin.sections')} />
      <div className="section-progress">{data.sections.map((section) =>
        <Link key={section.id} to={`${learnPath(specialVerbs)}?deck=${deck.id}&section=${section.id}`}>
          <strong>{section.title}</strong>
          <div className="progress-track"><span style={{ width: `${section.progress_percent}%` }} /></div>
          <div>
            <span>{t('common.progress', { current: number(section.learned), total: number(section.total) })}</span>
            {section.due > 0 && <span className="badge">{t('learn.due', { count: number(section.due) })}</span>}
          </div>
        </Link>,
      )}</div>
    </section>}
  </>;
}

export function ProgressPage({ specialVerbs = false }: { specialVerbs?: boolean }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const decks = useResource(() => api<Deck[]>(decksPath(specialVerbs)));
  if (decks.loading) return <PageLoading />;
  if (!decks.data) return <PageError message={decks.error} retry={() => void decks.reload()} />;
  const deck = resolveDeck(decks.data, params.get('deck'), specialVerbs ? user?.selected_verb_deck_id : user?.selected_deck_id);

  function chooseDeck(value: string) {
    const next = new URLSearchParams(params);
    next.set('deck', value);
    setParams(next);
  }

  const select = deck && decks.data.length > 1 && <DeckSelect decks={decks.data} value={deck.id} onChange={chooseDeck} />;
  return <main className="page-wrap">
    {specialVerbs ? select && <div className="page-header">{select}</div> : <PageHeader title={t('nav.progress')}>{select}</PageHeader>}
    {deck ? <DeckProgress deck={deck} specialVerbs={specialVerbs} />
      : <EmptyState icon={BarChart3} title={t(specialVerbs ? 'verbs.empty' : 'cards.noDeck')} />}
  </main>;
}
