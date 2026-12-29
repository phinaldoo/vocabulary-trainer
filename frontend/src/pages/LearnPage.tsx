import { ArrowLeft, ArrowRight, Check, Layers, RotateCcw, X } from 'lucide-react';
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, createIdempotencyKey } from '../api/client';
import { useResource } from '../api/useResource';
import { useAuth } from '../auth/AuthContext';
import { CardMetadata } from '../components/CardMetadata';
import { Field, SearchField, Select } from '../components/Controls';
import { DeckSelect } from '../components/DeckSelect';
import { PageHeader } from '../components/Headers';
import { HighlightedSolution } from '../components/HighlightedSolution';
import { EmptyState, PageError, PageLoading } from '../components/PageState';
import { ReviewCard } from '../components/ReviewCard';
import type { Deck, Direction, InputMode, ReviewResult, Section, SelectionMode, StudySession } from '../types';
import { cardCountOptions, isSpecialVerbDeck, learnPath, resolveDeck } from '../lib/learningMode';
import { useI18n } from '../i18n';

type CheckedAnswer = { correct: boolean; solution: string; match_kind: string | null; missing_meanings?: string[] };

const ratingOptions = [
  { value: 0, label: 'learn.ratingAgain', key: '1' },
  { value: 1, label: 'learn.ratingHard', key: '2' },
  { value: 2, label: 'learn.ratingGood', key: '3' },
  { value: 3, label: 'learn.ratingEasy', key: '4' },
] as const;

/** Longer texts get a smaller size, so a card fits its phrase without scrolling. */
function wordClass(text: string) {
  return text.length > 28 ? 'word long' : 'word';
}

/** Short lists are quicker to scan than to search. */
const searchableSections = 8;

function SectionPicker({ sections, selected, onSelect }: { sections: Section[]; selected: string[]; onSelect(value: string[]): void }) {
  const { language, number, t } = useI18n();
  const [query, setQuery] = useState('');
  const filtered = sections.filter((section) =>
    section.title.toLocaleLowerCase(language).includes(query.trim().toLocaleLowerCase(language)),
  );
  const total = sections.reduce((sum, section) => sum + section.total, 0);
  const cards = (count: number) => t(count === 1 ? 'common.cardsOne' : 'common.cardsMany', { count: number(count) });

  function toggle(id: string) {
    onSelect(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  }

  return (
    <div className="section-picker">
      {sections.length > searchableSections && <SearchField value={query} onChange={setQuery} label={t('learn.searchSection')} />}
      <div className="section-list" role="group" aria-label={t('admin.sections')}>
        <button type="button" aria-pressed={selected.length === 0} onClick={() => onSelect([])}>
          <span className="checkmark" aria-hidden="true"><Check /></span>
          <span><strong>{t('common.allSections')}</strong><small>{cards(total)}</small></span>
        </button>
        {filtered.map((section) => (
          <button key={section.id} type="button" aria-pressed={selected.includes(section.id)} onClick={() => toggle(section.id)}>
            <span className="checkmark" aria-hidden="true"><Check /></span>
            <span>
              <strong>{section.title}</strong>
              <small>{t('learn.sectionSummary', { cards: cards(section.total), percent: number(section.progress_percent) })}</small>
            </span>
            {section.due > 0 && <span className="badge">{t('learn.due', { count: number(section.due) })}</span>}
          </button>
        ))}
      </div>
      {filtered.length === 0 && query && <p role="status">{t('learn.noSections')}</p>}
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
  // The dashboard links here with start=1 to begin with the saved settings.
  const quickStart = params.get('start') === '1';
  const quickStarted = useRef(false);
  const sections = useResource(async () => ({
    deckId,
    items: await api<Section[]>(`/sections?deck_id=${deckId}`),
  }), deckId);
  const availableSections = sections.data?.deckId === deckId ? sections.data.items : null;

  useEffect(() => {
    if (sections.loading || sections.error || !availableSections) return;
    const valid = sectionIds.filter((id) => availableSections.some((section) => section.id === id));
    if (valid.length !== sectionIds.length) selectSection(valid);
    else if (quickStart && !quickStarted.current) {
      quickStarted.current = true;
      void begin();
    }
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
      if (quickStart) {
        const next = new URLSearchParams(params);
        next.delete('start');
        setParams(next, { replace: true });
      }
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
  if (quickStart && !error && !sections.error) return <PageLoading />;
  const latinAnswers = deck.front_matcher === 'latin-principal-parts-v1' && direction !== 'forward';

  return (
    <main className="page-wrap">
      {!specialVerbs && <PageHeader title={t('nav.learn')} />}

      <div className="setup-layout">
        <section className="panel panel-body setup-content">
          <DeckSelect decks={decks} value={deck.id} onChange={selectDeck} onSavingChange={setSavingDeck} disabled={starting} />
          {sections.loading ? <PageLoading />
            : sections.error || !availableSections ? <PageError message={sections.error} retry={() => void sections.reload()} />
              : <SectionPicker sections={availableSections} selected={sectionIds} onSelect={selectSection} />}
        </section>

        <section className="panel panel-body field-stack setup-options">
          <div className="choice-cards" role="group" aria-label={t('learn.studyMode')}>
            {(['typing', 'reveal'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={mode === value} className={mode === value ? 'choice-card selected' : 'choice-card'} onClick={() => setMode(value)}>
                {t(value === 'typing' ? 'settings.typeAnswer' : 'settings.revealCard')}
                <span className="checkmark round" aria-hidden="true"><Check /></span>
              </button>
            ))}
          </div>
          <Field label={t('settings.direction')} hintId="direction-hint" hint={latinAnswers && t('verbs.latinHint')}>
            <Select value={direction} aria-describedby={latinAnswers ? 'direction-hint' : undefined} onChange={(event) => setDirection(event.target.value as Direction)}>
              <option value="forward">{deck.front_label} → {deck.back_label}</option>
              <option value="reverse">{deck.back_label} → {deck.front_label}</option>
              <option value="mixed">{t('settings.mixed')}</option>
            </Select>
          </Field>
          <Field label={t('learn.selectionMode')} hintId="selection-hint" hint={selectionMode === 'adaptive' && t('learn.selectionHelp.adaptive')}>
            <Select value={selectionMode} aria-describedby={selectionMode === 'adaptive' ? 'selection-hint' : undefined} onChange={(event) => selectMode(event.target.value)}>
              {(['scheduled', 'random', 'adaptive', 'mistakes'] as const).map((value) => (
                <option key={value} value={value} disabled={value === 'mistakes' && cardFilter === 'new'}>{t(`learn.selection.${value}`)}</option>
              ))}
            </Select>
          </Field>
          <Field label={t('learn.cardFilter')}>
            <Select value={cardFilter} disabled={starting} onChange={(event) => selectCardFilter(event.target.value as CardFilter)}>
              {(['all', 'unknown', 'new'] as const).map((value) => <option key={value} value={value}>{t(`learn.cardFilter.${value}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('learn.cardCount')}>
            <Select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
              {cardCountOptions(limit).map((value) => <option key={value} value={value}>{number(value)}</option>)}
            </Select>
          </Field>
        </section>

        <div className="start-bar">
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button primary large wide" type="button" disabled={starting || savingDeck || sections.loading || Boolean(sections.error) || !availableSections} onClick={() => void begin()}>
            {starting ? t('learn.preparing') : <>{t('dashboard.start')} <ArrowRight /></>}
          </button>
        </div>
      </div>
    </main>
  );
}

function SessionComplete({ session, leave, specialVerbs }: { session: StudySession; leave(selection?: SelectionMode): void; specialVerbs: boolean }) {
  const { number, t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const empty = session.total === 0;
  const accuracy = session.reviewed ? Math.round((session.correct_reviewed / session.reviewed) * 100) : 0;

  // The last answer removed the focused control; continue at the result.
  useEffect(() => heading.current?.focus(), []);

  return (
    <main className="study-shell">
      <section className="completion-card panel">
        <h1 ref={heading} tabIndex={-1}>{t(session.selection_mode === 'mistakes' && empty ? 'learn.noMistakes' : 'learn.completed')}</h1>
        {!empty && <div className="completion-score">
          <strong>{number(accuracy)}%</strong>
          <p>{t('learn.knownCount', { known: number(session.correct_reviewed), total: number(session.reviewed) })}</p>
        </div>}
        <div className="completion-actions">
          <button type="button" className="button primary large" onClick={() => leave()}>{t('learn.newSessionButton')}</button>
          {session.correct_reviewed < session.reviewed && <button type="button" className="button secondary large" onClick={() => leave('mistakes')}><RotateCcw /> {t('learn.repeatMistakes')}</button>}
          <Link className="button ghost" to={specialVerbs ? '/verben' : '/'}>{t('learn.overview')}</Link>
        </div>
      </section>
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
      } else if (session.input_mode === 'typing' && checked && (!interactive || target?.closest('.answer-result')) && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault(); void rate(Number(event.key) - 1);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  if (session.complete || !card) return <SessionComplete session={session} leave={leave} specialVerbs={specialVerbs} />;

  const progress = session.total ? (session.reviewed / session.total) * 100 : 0;
  const promptLabel = card.direction === 'forward' ? session.front_label : session.back_label;
  const answerLabel = card.direction === 'forward' ? session.back_label : session.front_label;
  const suggestedRating = checked?.correct ? 2 : 0;

  const correctLabel = checked?.match_kind === 'omitted_accents' ? 'learn.omittedAccents' : 'learn.correct';

  const front = (
    <div className="card-face card-front">
      <div className="card-meta">
        <span>{promptLabel}</span>
        {card.is_new && <span className="badge">{t('learn.newCard')}</span>}
      </div>
      <div className="card-body">
        <h1 className={wordClass(card.prompt)} lang={card.prompt_language}>{card.prompt}</h1>
        <CardMetadata metadata={card.metadata} />
      </div>
    </div>
  );

  return (
    <main className="study-shell">
      <header className="study-header">
        <button className="icon-button" type="button" disabled={submitting} onClick={() => leave()} aria-label={t('learn.leave')}><ArrowLeft /></button>
        <strong>{card.section_title ?? session.deck_title}</strong>
        <span>{t('common.progress', { current: number(session.reviewed + 1), total: number(session.total) })}</span>
      </header>
      <div className="progress-track" role="progressbar" aria-label={t('nav.progress')} aria-valuenow={session.reviewed} aria-valuemin={0} aria-valuemax={session.total}><span style={{ width: `${progress}%` }} /></div>

      <section className={session.input_mode === 'typing' ? 'study-stage typing' : 'study-stage'}>
        <div className={session.cards.length > 1 ? 'card-stack' : 'card-stack last-card'}>
          {session.input_mode === 'reveal' ? <ReviewCard turnRef={cardRef} revealed={revealed} busy={submitting} turn={turnCard} rate={rate}>
            {front}
            {revealed && solution !== null && <div className="card-face card-back">
              <div className="card-meta"><span>{answerLabel}</span></div>
              <div className="card-body">
                <p className="word prompt" lang={card.prompt_language}>{card.prompt}</p>
                <h2 className={wordClass(solution)} lang={card.answer_language}>{solution}</h2>
                <CardMetadata metadata={card.metadata} />
              </div>
            </div>}
          </ReviewCard> : <div className="flashcard">{front}</div>}
        </div>

        {session.input_mode === 'reveal' && !revealed && <div className="review-actions">
          <button type="button" className="button primary continue-button" disabled={submitting} aria-keyshortcuts="Tab" onClick={() => void turnCard()}>{t('learn.flip')}</button>
        </div>}
        {session.input_mode === 'reveal' && revealed && <div className="review-actions binary-rating">
          <button type="button" className="button secondary" aria-keyshortcuts="ArrowLeft 1" disabled={submitting} onClick={() => void rate(false)}><ArrowLeft /> {t('learn.didNotKnow')}</button>
          <button type="button" className="button secondary" aria-keyshortcuts="ArrowRight 2" disabled={submitting} onClick={() => void rate(true)}>{t('learn.didKnow')} <ArrowRight /></button>
        </div>}

        {session.input_mode === 'typing' && !checked && <form className="answer-form" onSubmit={check}>
          <label className="sr-only" htmlFor="answer">{t('learn.yourAnswer')}</label>
          <div>
            <input ref={inputRef} id="answer" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" lang={card.answer_language}
              value={answer} readOnly={submitting} onChange={(event) => setAnswer(event.target.value)} placeholder={answerLabel} />
            {/^es(?:-|$)/i.test(card.answer_language) && (
              <div className="answer-characters" role="group" aria-label={t('learn.spanishCharacters')}>
                {Array.from('áéíóúüñ¿¡', (character) => (
                  <button type="button" lang="es" key={character} disabled={submitting}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertCharacter(character)}>{character}</button>
                ))}
              </div>
            )}
            <button className="button primary" disabled={!answer.trim() || submitting}>{t('learn.check')}</button>
          </div>
        </form>}
        {session.input_mode === 'typing' && checked && <section className={`answer-result ${checked.correct ? 'correct' : 'incorrect'}`}>
          <header className="answer-result-header">
            {checked.correct ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
            <div className="answer-result-copy" id="answer-result">
              <strong>{t(checked.correct ? correctLabel : checked.missing_meanings?.length ? 'learn.incomplete' : 'learn.notQuite')}</strong>
              <span><HighlightedSolution solution={checked.solution} answer={answer} language={card.answer_language} /></span>
              {!checked.correct && !!checked.missing_meanings?.length && <small>{t('learn.missingMeanings')} <b lang={card.answer_language}>{checked.missing_meanings.join(' · ')}</b></small>}
              {!checked.correct && <small>{t('learn.yourAnswer')}: <q lang={card.answer_language}>{answer.trim()}</q></small>}
            </div>
          </header>
          <div className="rating-grid">{ratingOptions.map((option) => (
            <button type="button" key={option.value} className={option.value === suggestedRating ? 'suggested' : undefined} aria-keyshortcuts={option.key} disabled={submitting} onClick={() => void rate(option.value)}>
              {t(option.label)} <kbd aria-hidden="true">{option.key}</kbd>
            </button>
          ))}</div>
          <div className="answer-actions">
            {!checked.correct && <button type="button" className="button secondary" disabled={submitting} onClick={() => void rate(2, true)}>{t('learn.acceptAnswer')}</button>}
            <button ref={actionRef} type="button" className="button primary next-card-button" aria-describedby="answer-result" aria-keyshortcuts="Enter" disabled={submitting} onClick={() => void rate(suggestedRating)}>{t('learn.nextCard')} <ArrowRight /></button>
          </div>
        </section>}
        {error && <p className="form-error" role="alert">{error}</p>}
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
  if (sessionId && !session) return <PageLoading />;
  if (session && (session.kind === 'special_verbs') !== specialVerbs) {
    return <Navigate replace to={`${learnPath(session.kind === 'special_verbs')}?${params}`} />;
  }
  if (session) return <Study specialVerbs={specialVerbs} key={`${session.id}:${session.cards[0]?.item_id ?? "complete"}`} session={session} setSession={setSession} leave={leave} />;
  if (decks.loading) return <PageLoading />;
  if (!decks.data) return <PageError message={decks.error} retry={() => void decks.reload()} />;
  const requestedDeck = decks.data.find((deck) => deck.id === params.get('deck'));
  if (requestedDeck && isSpecialVerbDeck(requestedDeck) !== specialVerbs) {
    return <Navigate replace to={`${learnPath(isSpecialVerbDeck(requestedDeck))}?${params}`} />;
  }
  if (availableDecks.length === 0) return <main className="page-wrap">
    {!specialVerbs && <PageHeader title={t('nav.learn')} />}
    <EmptyState icon={Layers} title={t(specialVerbs ? 'verbs.empty' : 'cards.noDeck')} />
  </main>;
  return <Setup decks={availableDecks} start={start} specialVerbs={specialVerbs} />;
}
