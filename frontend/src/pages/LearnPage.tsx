import { DeckSelect } from '../components/DeckSelect';
import { ReviewCard } from '../components/ReviewCard';
import { CardMetadata } from '../components/CardMetadata';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Keyboard,
  Layers3,
  RotateCcw,
  Search,
  Sparkles,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, createIdempotencyKey } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { PageError, PageLoading } from '../components/PageState';
import { HighlightedSolution } from '../components/HighlightedSolution';
import type { Deck, Direction, InputMode, ReviewResult, Section, SelectionMode, StudySession } from '../types';
import { cardCountOptions, isSpecialVerbDeck, learnPath, resolveDeck } from '../lib/learningMode';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/messages';

type CheckedAnswer = { correct: boolean; solution: string; match_kind: string | null; missing_meanings?: string[] };

const ratingOptions = [
  { value: 0, label: 'learn.ratingAgain', key: '1', tone: 'again' },
  { value: 1, label: 'learn.ratingHard', key: '2', tone: 'hard' },
  { value: 2, label: 'learn.ratingGood', key: '3', tone: 'good' },
  { value: 3, label: 'learn.ratingEasy', key: '4', tone: 'easy' },
] as const;

function SectionPicker({
  sections,
  selected,
  onSelect,
}: {
  sections: Section[];
  selected: string[];
  onSelect(value: string[]): void;
}) {
  const { language, number, t } = useI18n();
  const [query, setQuery] = useState('');
  const filtered = sections.filter((section) =>
    section.title.toLocaleLowerCase(language).includes(query.trim().toLocaleLowerCase(language)),
  );
  const total = sections.reduce((sum, section) => sum + section.total, 0);

  return (
    <div className="chapter-picker">
      <label className="search-field" htmlFor="section-search">
        <Search aria-hidden="true" />
        <input id="section-search" aria-label={t('learn.searchSection')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('learn.searchSection')} />
      </label>
      <div className="chapter-grid" role="group" aria-label={t('learn.chooseSection')}>
        <button type="button" aria-pressed={selected.length === 0} className={selected.length === 0 ? 'selected all-chapters' : 'all-chapters'} onClick={() => onSelect([])}>
          <span><Layers3 /> {t('common.allSections')}</span><small>{t(total === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(total) })}</small>
        </button>
        {filtered.map((section) => (
          <button key={section.id} type="button" aria-pressed={selected.includes(section.id)} className={selected.includes(section.id) ? 'selected' : ''} onClick={() => onSelect(selected.includes(section.id) ? selected.filter((id) => id !== section.id) : [...selected, section.id])}>
            <span>{selected.includes(section.id) && <Check aria-hidden="true" />}{section.title}</span>
            <small>{t('learn.sectionSummary', { cards: t(section.total === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(section.total) }), percent: number(section.progress_percent) })}</small>
            {section.due > 0 && <em>{t('learn.due', { count: number(section.due) })}</em>}
          </button>
        ))}
      </div>
    </div>
  );
}

type CardFilter = 'all' | 'unknown' | 'new';

function getCardFilter(params: URLSearchParams): CardFilter {
  const filter = params.get('cardFilter');
  if (filter === 'unknown' || filter === 'new') return filter;
  return params.get('skipKnown') === '1' ? 'unknown' : 'all';
}

type StartConfig = {
  deck_id: string;
  section_id: string | null;
  section_ids: string[];
  direction: Direction;
  input_mode: InputMode;
  selection_mode: SelectionMode;
  cardFilter: CardFilter;
  limit: number;
};

function Setup({ decks, start, specialVerbs }: { decks: Deck[]; start(config: StartConfig): Promise<void>; specialVerbs: boolean }) {
  const { user } = useAuth();
  const { number, t } = useI18n();
  const [params, setParams] = useSearchParams();
  const requestedDeck = params.get('deck');
  const remembered = specialVerbs ? user?.selected_verb_deck_id : user?.selected_deck_id;
  const deck = resolveDeck(decks, requestedDeck, remembered);
  const deckId = deck?.id ?? '';
  const sectionIds = (() => {
    if (params.has('section')) return [...new Set(params.getAll('section').filter(Boolean))];
    if (requestedDeck || specialVerbs || deckId !== user?.selected_deck_id) return [];
    return user?.selected_section_ids ?? (user?.selected_section_id ? [user.selected_section_id] : []);
  })();
  const requestedDirection = params.get('direction');
  const [direction, setDirection] = useState<Direction>(
    requestedDirection === 'forward' || requestedDirection === 'reverse' || requestedDirection === 'mixed'
      ? requestedDirection : specialVerbs ? 'forward' : user?.direction ?? 'forward',
  );
  const [mode, setMode] = useState<InputMode>(user?.input_mode ?? 'typing');
  const requestedSelection = params.get('selection');
  const preferredSelection =
    requestedSelection === 'random' || requestedSelection === 'adaptive' || requestedSelection === 'scheduled' || requestedSelection === 'mistakes'
      ? requestedSelection : specialVerbs ? 'scheduled' : user?.selection_mode ?? 'scheduled';
  const cardFilter = getCardFilter(params);
  const selectionMode = cardFilter === 'new' && preferredSelection === 'mistakes' ? 'scheduled' : preferredSelection;
  const [limit, setLimit] = useState(user?.daily_goal ?? 12);
  const [savingDeck, setSavingDeck] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const sections = useResource(async () => ({
    deckId,
    items: await api<Section[]>(`/sections?deck_id=${deckId}`),
  }), deckId);
  const availableSections = sections.data?.deckId === deckId ? sections.data.items : null;

  useEffect(() => {
    if (sections.loading || sections.error || !availableSections) return;
    const valid = sectionIds.filter((id) => availableSections.some((section) => section.id === id));
    if (valid.length !== sectionIds.length) selectSection(valid);
  }, [sectionIds, availableSections, sections.loading, sections.error, deckId]);

  async function begin() {
    if (!deck) return;
    setStarting(true);
    setError('');
    try {
      await start({
        deck_id: deck.id,
        section_id: sectionIds.length === 1 ? sectionIds[0]! : null,
        section_ids: sectionIds,
        direction,
        input_mode: mode,
        selection_mode: selectionMode,
        cardFilter,
        limit,
      });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('learn.startError'));
    } finally {
      setStarting(false);
    }
  }

  function selectDeck(value: string) {
    const next = new URLSearchParams(params);
    next.set('deck', value);
    next.delete('section');
    setParams(next, { replace: true });
  }

  function selectSection(value: string[]) {
    const next = new URLSearchParams(params);
    next.delete('section');
    for (const id of value) next.append('section', id);
    next.set('deck', deckId);
    setParams(next, { replace: true });
  }

  function selectCardFilter(filter: CardFilter) {
    const next = new URLSearchParams(params);
    next.delete('skipKnown');
    if (filter === 'all') next.delete('cardFilter');
    else next.set('cardFilter', filter);
    setError('');
    setParams(next, { replace: true });
  }

  function selectMode(value: string) {
    const next = new URLSearchParams(params);
    next.set('selection', value);
    setError('');
    setParams(next, { replace: true });
  }

  if (!deck) return null;
  const sectionTitle = availableSections?.filter((section) => sectionIds.includes(section.id)).map((section) => section.title).join(', ');

  return (
    <main className="page-wrap learn-setup">
      <header className="page-header"><p className="section-kicker">{t(specialVerbs ? 'verbs.title' : 'learn.newSession')}</p><h1>{t('learn.whatToday')}</h1><p>{t('learn.setupIntro')}</p></header>

      <section className="setup-section panel">
        <div className="setup-heading"><span><Layers3 aria-hidden="true" /></span><h2>{t('learn.chooseDeckSection')}</h2></div>
        <label className="deck-select"><span>{t('common.deck')}</span><DeckSelect decks={decks} value={deck.id} onChange={selectDeck} onSavingChange={setSavingDeck} disabled={starting} showLanguages /></label>
        {sections.loading ? <PageLoading label={t('common.sectionsLoading')} /> : sections.error ? <PageError message={sections.error} retry={() => void sections.reload()} /> : availableSections ? <SectionPicker sections={availableSections} selected={sectionIds} onSelect={selectSection} /> : <PageError message={sections.error} retry={() => void sections.reload()} />}
      </section>

      {deck.front_matcher === 'latin-principal-parts-v1' && <p className="panel verb-study-hint">{t('verbs.practiceHelp')}</p>}
      <section className="setup-two-column">
        <article className="setup-section panel">
          <div className="setup-heading"><span><Keyboard aria-hidden="true" /></span><h2>{t('learn.studyMode')}</h2></div>
          <div className="choice-cards">
            <button type="button" aria-pressed={mode === 'typing'} className={mode === 'typing' ? 'selected' : ''} onClick={() => setMode('typing')}>
              <span className="choice-icon"><Keyboard /></span><strong>{t('settings.typeAnswer')}</strong><small>{t('learn.typeAnswerText')}</small>{mode === 'typing' && <CheckCircle2 className="choice-check" />}
            </button>
            <button type="button" aria-pressed={mode === 'reveal'} className={mode === 'reveal' ? 'selected' : ''} onClick={() => setMode('reveal')}>
              <span className="choice-icon"><Layers3 /></span><strong>{t('settings.revealCard')}</strong><small>{t('learn.revealText')}</small>{mode === 'reveal' && <CheckCircle2 className="choice-check" />}
            </button>
          </div>
        </article>
        <article className="setup-section panel compact-settings">
          <div className="setup-heading"><span><SlidersHorizontal aria-hidden="true" /></span><h2>{t('learn.directionSize')}</h2></div>
          <label><span>{t('settings.direction')}</span><div className="select-wrap"><select value={direction} onChange={(event) => setDirection(event.target.value as Direction)}><option value="forward">{deck.front_label} → {deck.back_label}</option><option value="reverse">{deck.back_label} → {deck.front_label}</option><option value="mixed">{t('settings.mixed')}</option></select><ChevronDown /></div></label>
          <label>
            <span>{t('learn.selectionMode')}</span>
            <div className="select-wrap">
              <select aria-describedby="selection-help" value={selectionMode} onChange={(event) => selectMode(event.target.value)}>
                {(['scheduled', 'random', 'adaptive', 'mistakes'] as const).map((value) => (
                  <option key={value} value={value} disabled={value === 'mistakes' && cardFilter === 'new'}>
                    {t(`learn.selection.${value}`)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </label>
          <p id="selection-help">{t(selectionMode === 'scheduled' && cardFilter === 'new' ? 'learn.selectionHelp.scheduledNew' : `learn.selectionHelp.${selectionMode}`)} {t('learn.randomSections')}</p>
          <label>
            <span>{t('learn.cardFilter')}</span>
            <div className="select-wrap">
              <select
                value={cardFilter}
                disabled={starting}
                aria-describedby={cardFilter === 'all' ? undefined : 'card-filter-help'}
                onChange={(event) => selectCardFilter(event.target.value as CardFilter)}
              >
                <option value="all">{t('learn.cardFilter.all')}</option>
                <option value="unknown">{t('learn.cardFilter.unknown')}</option>
                <option value="new">{t('learn.cardFilter.new')}</option>
              </select>
              <ChevronDown />
            </div>
          </label>
          {cardFilter !== 'all' && <p id="card-filter-help">{t(`learn.cardFilterHelp.${cardFilter}`)}</p>}
          <label><span>{t('learn.cardCount')}</span><div className="select-wrap"><select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>{cardCountOptions(limit).map((value) => <option key={value} value={value}>{t(value === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(value) })}</option>)}</select><ChevronDown /></div></label>
        </article>
      </section>
      {error && <p className="form-error centered" role="alert">{error}</p>}
      <div className="setup-footer"><div><strong>{deck.title}</strong><span> · {sectionTitle || t('common.allSections')} · {t(`learn.selection.${selectionMode}`)} · {mode === 'typing' ? t('learn.modeTyping') : t('settings.revealCard')} · {t(limit === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(limit) })}</span></div><button className="button primary large" type="button" disabled={starting || savingDeck || sections.loading || Boolean(sections.error) || !availableSections} onClick={() => void begin()}>{starting ? t('learn.preparing') : t('dashboard.start')} {!starting && <ArrowRight />}</button></div>
    </main>
  );
}

function Study({ session, setSession, leave, specialVerbs }: { session: StudySession; setSession(value: StudySession): void; leave(selection?: SelectionMode): void; specialVerbs: boolean }) {
  const { number, t } = useI18n();
  const card = session.cards[0] ?? null;
  const [answer, setAnswer] = useState('');
  const [checked, setChecked] = useState<CheckedAnswer | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [solution, setSolution] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const startedAt = useRef(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const reviewAttemptRef = useRef<{ cardId: string; body: Record<string, unknown> } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  function insertCharacter(character: string) {
    const input = inputRef.current;
    if (!input || inFlightRef.current) return;
    input.setRangeText(character, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
    setAnswer(input.value);
    input.focus();
  }

  async function check(event: FormEvent) {
    event.preventDefault();
    if (!card || !answer.trim() || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitting(true); setError('');
    try {
      const result = await api<CheckedAnswer>(`/study-sessions/${session.id}/check`, { method: 'POST', body: JSON.stringify({ item_id: card.item_id, answer }) });
      if (mountedRef.current) setChecked(result);
    } catch (caught) {
      if (mountedRef.current) setError(caught instanceof ApiError ? caught.message : t('learn.checkError'));
    } finally { inFlightRef.current = false; if (mountedRef.current) setSubmitting(false); }
  }

  async function turnCard() {
    if (!card || inFlightRef.current) return;
    if (solution !== null) {
      setRevealed(!revealed);
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true); setError('');
    try {
      const result = await api<{ solution: string }>(`/study-sessions/${session.id}/items/${card.item_id}/reveal`, { method: 'POST' });
      if (mountedRef.current) { setSolution(result.solution); setRevealed(true); }
    } catch (caught) {
      if (mountedRef.current) setError(caught instanceof ApiError ? caught.message : t('learn.revealError'));
    } finally { inFlightRef.current = false; if (mountedRef.current) setSubmitting(false); }
  }

  async function rate(value: number | boolean, acceptAsCorrect = false) {
    if (!card || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitting(true); setError('');
    const response = session.input_mode === 'typing'
      ? { type: 'typing', answer, rating: Number(value), ...(acceptAsCorrect ? { accept_as_correct: true } : {}) }
      : { type: 'self_assessment', known: Boolean(value) };
    const attempt = reviewAttemptRef.current?.cardId === card.item_id
      ? reviewAttemptRef.current
      : {
          cardId: card.item_id,
          body: {
            idempotency_key: createIdempotencyKey(),
            item_id: card.item_id,
            base_version: card.state_version,
            response_ms: Math.min(600000, Date.now() - startedAt.current),
            response,
          },
        };
    reviewAttemptRef.current = attempt;
    try {
      const result = await api<ReviewResult>(`/study-sessions/${session.id}/reviews`, { method: 'POST', body: JSON.stringify(attempt.body) });
      if (!mountedRef.current) return;
      reviewAttemptRef.current = null;
      setSession({ ...session, reviewed: result.reviewed, correct_reviewed: result.correct_reviewed, complete: result.complete, cards: session.cards.slice(1) });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status < 500) reviewAttemptRef.current = null;
      if (mountedRef.current) setError(caught instanceof ApiError ? caught.message : t('learn.saveProgressError'));
    } finally { inFlightRef.current = false; if (mountedRef.current) setSubmitting(false); }
  }

  // Focus only after the relevant input/button has committed and is enabled.
  // Each session item mounts its own Study instance, so stale effects cannot
  // restore focus to the previous card after an asynchronous review.
  useLayoutEffect(() => {
    if (submitting) return;
    // A revealed flashcard must never focus a rating: Space/Enter would submit it.
    const target = session.input_mode === 'reveal' ? cardRef.current : checked ? actionRef.current : inputRef.current;
    target?.focus();
  }, [checked, revealed, submitting, session.input_mode]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!card || event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const interactive = Boolean(target?.closest('input, textarea, select, button, a, [contenteditable="true"]'));
      if (session.input_mode === 'typing' && checked && event.key === 'Enter' && (!interactive || target?.closest('.answer-result'))) {
        event.preventDefault();
        if (!submitting && !event.repeat) void rate(checked.correct ? 2 : 0);
        return;
      }
      if (submitting || event.repeat) return;
      const onCard = target?.closest('.card-turn-target');
      const onReviewControl = onCard || target?.closest('.continue-button, .binary-rating');
      if (session.input_mode === 'reveal' && !event.shiftKey) {
        if (event.key === 'Tab' && !revealed && (!interactive || onReviewControl)) {
          // Let Tab continue through the controls. Shift+Tab always navigates back.
          void turnCard();
        } else if (!revealed && !interactive && (event.key === ' ' || event.key === 'Enter')) {
          event.preventDefault();
          void turnCard();
        } else if (revealed && (!interactive || onReviewControl) && ['ArrowLeft', 'ArrowRight', '1', '2'].includes(event.key)) {
          event.preventDefault();
          void rate(event.key === 'ArrowRight' || event.key === '2');
        }
      } else if (session.input_mode === 'typing' && checked && !interactive && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault(); void rate(Number(event.key) - 1);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  if (session.complete || !card) {
    const accuracy = session.reviewed ? Math.round((session.correct_reviewed / session.reviewed) * 100) : 0;
    return <main className="study-shell"><section className="completion-card panel"><span className="completion-icon"><Sparkles /></span><p className="section-kicker">{t('learn.completed')}</p><h1>{t(session.selection_mode === 'mistakes' && session.total === 0 ? 'learn.noMistakes' : 'learn.wellDone')}</h1><p>{session.selection_mode === 'mistakes' && session.total === 0 ? t('learn.noMistakesText') : t('learn.completedText', { count: number(session.reviewed), source: session.section_titles?.join(', ') || session.section_title || session.deck_title })}</p><div className="completion-stats"><div><strong>{number(session.reviewed)}</strong><span>{t('learn.reviewed')}</span></div><div><strong>{number(accuracy)}%</strong><span>{t('learn.known')}</span></div></div><div className="completion-actions">{session.correct_reviewed < session.reviewed && <button className="button secondary" onClick={() => leave('mistakes')}><RotateCcw /> {t('learn.repeatMistakes')}</button>}<button className="button primary" onClick={() => leave()}>{t('learn.newSessionButton')}</button><Link className="button secondary" to={specialVerbs ? "/verben" : "/"}>{t('learn.overview')}</Link></div></section></main>;
  }

  const progress = session.total ? (session.reviewed / session.total) * 100 : 0;
  const promptLabel = card.direction === 'forward' ? session.front_label : session.back_label;
  const answerLabel = card.direction === 'forward' ? session.back_label : session.front_label;

  const correctLabel = checked?.match_kind === 'omitted_accents' ? 'learn.omittedAccents' : 'landing.correct';

  const front = (
    <div className="card-face card-front">
      <div className="card-meta"><span>{promptLabel}</span>{card.is_new && <em>{t('learn.newCard')}</em>}</div>
      <p>{t('learn.question', { language: answerLabel })}</p>
      <h1 lang={card.prompt_language}>{card.prompt}</h1>
      <CardMetadata metadata={card.metadata} />
    </div>
  );

  return (
    <main className="study-shell">
      <header className="study-header"><button className="icon-button" type="button" disabled={submitting} onClick={() => leave()} aria-label={t('learn.leave')}><ArrowLeft /></button><div><span>{card.section_title ?? session.deck_title}</span><small>{promptLabel} → {answerLabel}</small></div><strong>{number(session.reviewed + 1)} <span>{t('common.of')} {number(session.total)}</span></strong></header>
      <div className="study-progress" role="progressbar" aria-label={t('nav.progress')} aria-valuenow={session.reviewed} aria-valuemin={0} aria-valuemax={session.total}><span style={{ width: `${progress}%` }} /></div>
      <section className="study-stage">
        {session.input_mode === 'reveal' ? <ReviewCard turnRef={cardRef} revealed={revealed} busy={submitting} turn={turnCard} rate={rate}>
          {front}
          {revealed && <div className="card-face card-back"><div className="card-meta"><span>{t('learn.solution', { language: answerLabel })}</span><CheckCircle2 /></div><p>{t('learn.solutionIs')}</p><h2 lang={card.answer_language}>{solution}</h2><CardMetadata metadata={card.metadata} /></div>}
        </ReviewCard> : <div className="flashcard">{front}</div>}

        {session.input_mode === 'typing' && !checked && (
          <form className="answer-form" onSubmit={check}>
            <label htmlFor="answer">{t('learn.yourAnswer')}</label>
            <div>
              <input ref={inputRef} id="answer" autoComplete="off" value={answer} readOnly={submitting}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder={t('learn.answerPlaceholder', { language: answerLabel })} />
              {/^es(?:-|$)/i.test(card.answer_language) && (
                <div className="answer-characters" role="group" aria-label={t('learn.spanishCharacters')}>
                  {Array.from('áéíóúüñ¿¡', (character) => (
                    <button type="button" lang="es" key={character} disabled={submitting}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => insertCharacter(character)}>{character}</button>
                  ))}
                </div>
              )}
              <button className="button primary" disabled={!answer.trim() || submitting}>{t('learn.check')} <ArrowRight /></button>
            </div>
          </form>
        )}
        {session.input_mode === 'typing' && checked && <section className={`answer-result ${checked.correct ? 'correct' : 'incorrect'}`}><header className="answer-result-header">{checked.correct ? <Check /> : <X />}<div className="answer-result-copy"><strong>{checked.correct ? t(correctLabel) : checked.missing_meanings?.length ? t('learn.incomplete') : t('learn.notQuite')}</strong>{!checked.correct && !!checked.missing_meanings?.length && <span>{t('learn.missingMeanings')} <b lang={card.answer_language}>{checked.missing_meanings.join(' · ')}</b></span>}<span>{t('learn.solutionInline')} <HighlightedSolution solution={checked.solution} answer={answer} language={card.answer_language} /></span></div></header>{!checked.correct && <button type="button" className="button secondary accept-answer-button" disabled={submitting} onClick={() => void rate(2, true)}><Check /> {t('learn.acceptAnswer')}</button>}<div className="rating-grid">{ratingOptions.map((option) => <button type="button" key={option.value} className={option.tone} disabled={submitting} onClick={() => void rate(option.value)}>{option.value === 0 && <RotateCcw />}<span>{t(option.label as MessageKey)}<small>{t('learn.key', { key: option.key })}</small></span></button>)}</div><button ref={actionRef} type="button" className="button primary next-card-button" disabled={submitting} onClick={() => void rate(checked.correct ? 2 : 0)}>{t('learn.nextCard')} <small>{t('learn.key', { key: 'Enter' })}</small><ArrowRight /></button></section>}
        {session.input_mode === 'reveal' && !revealed && <button className="button primary large continue-button" disabled={submitting} aria-keyshortcuts="Tab" onClick={() => void turnCard()}>{t('learn.flip')} <Layers3 /></button>}
        {session.input_mode === 'reveal' && revealed && <div className="binary-rating"><button className="button secondary no" aria-keyshortcuts="ArrowLeft 1" disabled={submitting} onClick={() => void rate(false)}><X /> {t('learn.didNotKnow')} <kbd aria-hidden="true">←</kbd></button><button className="button secondary yes" aria-keyshortcuts="ArrowRight 2" disabled={submitting} onClick={() => void rate(true)}><Check /> {t('learn.didKnow')} <kbd aria-hidden="true">→</kbd></button></div>}
        {session.input_mode === 'reveal' && <p className="review-card-hint" id="review-card-hint">{t(revealed ? 'learn.swipeHint' : 'learn.turnHint')}</p>}
        {error && <p className="form-error centered" role="alert">{error}</p>}
      </section>
    </main>
  );
}

export function LearnPage({ specialVerbs = false }: { specialVerbs?: boolean }) {
  const { t } = useI18n();
  const { user, updateUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const [session, setSession] = useState<StudySession | null>(null);
  const [resumeError, setResumeError] = useState('');
  const decks = useResource(() => api<Deck[]>('/decks?kind=all'));
  const availableDecks = decks.data?.filter((deck) => isSpecialVerbDeck(deck) === specialVerbs) ?? [];
  const sessionId = params.get('session');

  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setResumeError('');
      return;
    }
    let active = true;
    setSession((current) => current?.id === sessionId ? current : null);
    setResumeError('');
    void api<StudySession>(`/study-sessions/${sessionId}`)
      .then((value) => { if (active) setSession(value); })
      .catch((caught: unknown) => { if (active) setResumeError(caught instanceof ApiError ? caught.message : t('learn.resumeError')); });
    return () => { active = false; };
  }, [sessionId]);

  async function start({ cardFilter, ...config }: StartConfig) {
    const next = await api<StudySession>('/study-sessions', {
      method: 'POST',
      body: JSON.stringify({ ...config, skip_known: cardFilter === 'unknown', new_only: cardFilter === 'new' }),
    });
    if (user && specialVerbs) {
      updateUser({ ...user, selected_verb_deck_id: config.deck_id });
    } else if (user && next.kind !== 'special_verbs' && !specialVerbs) {
      updateUser({
        ...user,
        selected_deck_id: config.deck_id,
        selected_section_id: config.section_id,
        selected_section_ids: config.section_ids,
        direction: config.direction,
        input_mode: config.input_mode,
        selection_mode: config.selection_mode,
      });
    }
    setSession(next);
    const search = new URLSearchParams();
    search.set('session', next.id);
    if (cardFilter !== 'all') search.set('cardFilter', cardFilter);
    setParams(search, { replace: true });
  }

  function leave(selection?: SelectionMode) {
    setSession(null);
    const search = new URLSearchParams();
    if (session?.deck_id) search.set('deck', session.deck_id);
    if (session?.direction) search.set('direction', session.direction);
    for (const id of session?.section_ids ?? (session?.section_id ? [session.section_id] : [])) search.append('section', id);
    if (selection ?? session?.selection_mode) search.set('selection', selection ?? session!.selection_mode);
    const cardFilter = getCardFilter(params);
    if (cardFilter !== 'all') {
      search.set('cardFilter', cardFilter === 'new' && selection === 'mistakes' ? 'unknown' : cardFilter);
    }
    setParams(search, { replace: true });
  }

  if (resumeError) return <PageError message={resumeError} retry={() => setParams({}, { replace: true })} />;
  if (sessionId && !session) return <PageLoading label={t('learn.sessionLoading')} />;
  if (session && (session.kind === 'special_verbs') !== specialVerbs) {
    return <Navigate replace to={`${learnPath(session.kind === 'special_verbs')}?${params}`} />;
  }
  if (session) return <Study specialVerbs={specialVerbs} key={`${session.id}:${session.cards[0]?.item_id ?? "complete"}`} session={session} setSession={setSession} leave={leave} />;
  if (decks.loading) return <PageLoading label={t('common.decksLoading')} />;
  if (!decks.data) return <PageError message={decks.error} retry={() => void decks.reload()} />;
  const requestedDeck = decks.data.find((deck) => deck.id === params.get('deck'));
  if (requestedDeck && isSpecialVerbDeck(requestedDeck) !== specialVerbs) {
    return <Navigate replace to={`${learnPath(isSpecialVerbDeck(requestedDeck))}?${params}`} />;
  }
  if (availableDecks.length === 0) return <main className="page-wrap"><section className="empty-state panel"><Layers3 /><h2>{t(specialVerbs ? 'verbs.empty' : 'cards.noDeck')}</h2><p>{t(specialVerbs ? 'verbs.emptyHelp' : 'learn.emptyDecksText')}</p></section></main>;
  return <Setup decks={availableDecks} start={start} specialVerbs={specialVerbs} />;
}
