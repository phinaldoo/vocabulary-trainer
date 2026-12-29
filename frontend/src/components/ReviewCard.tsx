import { Check, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { PointerEvent, ReactNode, Ref } from 'react';
import { useI18n } from '../i18n';

type Props = {
  children: ReactNode;
  revealed: boolean;
  busy: boolean;
  turn(): void;
  rate(known: boolean): void;
  turnRef: Ref<HTMLButtonElement>;
};

const tapSlop = 8;
const swipeDistance = 64;

export function ReviewCard({ children, revealed, busy, turn, rate, turnRef }: Props) {
  const { t } = useI18n();
  const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState(0);
  const offset = Math.max(-90, Math.min(90, drag * 0.55));
  const armed = Math.abs(drag) >= swipeDistance ? ' armed' : '';

  function cancel() {
    pointer.current = null;
    suppressClick.current = true;
    setDrag(0);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary) {
      cancel();
      return;
    }
    if (busy || event.button !== 0) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= tapSlop && !start.moved) return;
    start.moved = true;
    if (Math.abs(dy) > Math.abs(dx)) {
      cancel();
      return;
    }
    if (revealed) setDrag(dx);
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    suppressClick.current = start.moved || Math.max(Math.abs(dx), Math.abs(dy)) > tapSlop;
    pointer.current = null;
    setDrag(0);
    if (revealed && !busy && Math.abs(dx) >= swipeDistance && Math.abs(dx) > Math.abs(dy) * 1.5) {
      rate(dx > 0);
    }
  }

  return <div className={`flashcard flip-mode${revealed ? ' revealed' : ''}`}
    style={offset ? { transform: `translateX(${offset}px) rotate(${offset / 22}deg)`, transition: 'none' } : undefined}>
    {children}
    {drag > tapSlop && <span className={`swipe-label yes${armed}`} aria-hidden="true"><Check /> {t('learn.didKnow')}</span>}
    {drag < -tapSlop && <span className={`swipe-label no${armed}`} aria-hidden="true"><X /> {t('learn.didNotKnow')}</span>}
    <button ref={turnRef} type="button" className="card-turn-target" disabled={busy} aria-label={t('learn.turnCard')}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel}
      onLostPointerCapture={() => { if (pointer.current) cancel(); }}
      onClick={event => {
        if (!suppressClick.current || event.detail === 0) turn();
      }} />
  </div>;
}
