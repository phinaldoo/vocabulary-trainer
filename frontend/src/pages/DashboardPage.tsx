import { ArrowRight, BookOpen, Check, Flame } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, PanelHeader } from '../components/Headers';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { Stages } from '../components/Stages';
import type { Dashboard } from '../types';
import { useI18n } from '../i18n';

const ringLength = 2 * Math.PI * 25;

export function DashboardPage() {
  const { user } = useAuth();
  const { date, number, t } = useI18n();
  const resource = useResource(() => api<Dashboard>('/dashboard'), user?.selected_deck_id ?? 'default');
  if (resource.loading) return <PageLoading />;
  if (!resource.data) return <PageError message={resource.error} retry={() => void resource.reload()} />;
  const data = resource.data;
  const deck = data.deck;
  if (!deck) return <main className="page-wrap">
    <PageHeader title={t('nav.home')} />
    <EmptyState icon={BookOpen} title={t('cards.noDeck')}>
      {user?.role === 'admin' && <Link className="button primary" to="/admin">{t('dashboard.openAdmin')} <ArrowRight /></Link>}
    </EmptyState>
  </main>;

  // The API's due count covers the entire deck, even when practice is filtered.
  const sectionCount = user?.selected_deck_id === deck.id
    ? user.selected_section_ids?.length ?? (user.selected_section_id ? 1 : 0)
    : 0;
  const sectionPractice = data.due_count > 0 && sectionCount > 0;
  const sessionTitle = data.due_count === 0 ? t('dashboard.doneToday')
    : sectionPractice ? deck.title
    : t(data.due_count === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(data.due_count) });
  // The count covers due and new cards, so a saved "mistakes only" choice must not narrow it.
  const quickStart = user?.selection_mode === 'mistakes' ? '/lernen?start=1&selection=scheduled' : '/lernen?start=1';
  const goal = user?.daily_goal ?? 12;
  const goalShare = Math.min(data.reviewed_today / goal, 1);
  const maximum = Math.max(...data.weekly_activity.map((day) => day.count), 1);
  const weekday = (day: string) => date(`${day}T12:00:00`, { weekday: 'short' });

  return (
    <main className="page-wrap">
      <PageHeader title={t('nav.home')} />

      <div className="dashboard-grid">
        <section className="session-card inverse">
          <h2>{sessionTitle}</h2>
          <p>{sectionPractice ? t(sectionCount === 1 ? 'learn.sectionsOne' : 'learn.sectionsMany', { count: number(sectionCount) }) : deck.title}</p>
          <div className="actions">
            {/* With cards due, the saved settings start right away. Otherwise there is a choice to make. */}
            <Link className="button primary large" to={data.due_count > 0 ? quickStart : '/lernen'}>{t('dashboard.start')} <ArrowRight /></Link>
            <Link className="button secondary large" to={`/lernen?deck=${deck.id}&selection=random&section=`}>{t('learn.randomPractice')}</Link>
          </div>
        </section>

        <section className="today-card panel">
          <div>
            <span className="today-icon goal-ring" aria-hidden="true">
              <svg className="ring" viewBox="0 0 56 56">
                <circle cx="28" cy="28" r="25" />
                {goalShare > 0 && <circle cx="28" cy="28" r="25" strokeDasharray={ringLength} strokeDashoffset={ringLength * (1 - goalShare)} />}
              </svg>
              {goalShare === 1 && <Check />}
            </span>
            <div><strong>{t('common.progress', { current: number(data.reviewed_today), total: number(goal) })}</strong><p>{t('settings.dailyGoal')}</p></div>
          </div>
          <div>
            <span className="today-icon" aria-hidden="true"><Flame /></span>
            <div><strong>{number(data.streak)}</strong><p>{t(data.streak === 1 ? 'common.dayOne' : 'common.dayMany')}</p></div>
          </div>
        </section>

        <section className="panel panel-body">
          <PanelHeader title={t('dashboard.reviewedCards')} />
          <div className="week-chart" role="img" aria-label={t('dashboard.activityLabel', { days: data.weekly_activity.map((day) => `${weekday(day.date)} ${number(day.count)}`).join(', ') })}>
            {data.weekly_activity.map((day) => <div key={day.date} className={day.today ? 'today' : undefined}>
              <div className="week-column">{number(day.count)}<i style={{ '--share': day.count / maximum } as CSSProperties} /></div>
              <small>{weekday(day.date)}</small>
            </div>)}
          </div>
        </section>

        <section className="panel panel-body deck-summary">
          <PanelHeader title={t('nav.progress')} />
          <Stages stages={[
            { stage: 'mastered', label: t('cards.statusMastered'), value: data.mastered_count },
            { stage: 'learning', label: t('dashboard.inProgress'), value: data.learned_count - data.mastered_count },
            { stage: 'new', label: t('cards.statusNew'), value: data.total_count - data.learned_count },
          ]} />
        </section>
      </div>

      {data.difficult.length > 0 && <section className="panel panel-body">
        <PanelHeader title={t('dashboard.reviewAgain')} />
        <div className="difficult-list">{data.difficult.map((card) =>
          <Link key={card.id} to={`/lernen?deck=${card.deck_id}${card.section_id ? `&section=${card.section_id}` : ''}`}>
            <span><span className="word" lang={card.front_language}>{card.front_text}</span><small>{card.back_text}</small></span>
            <ArrowRight aria-hidden="true" />
          </Link>,
        )}</div>
      </section>}
    </main>
  );
}
