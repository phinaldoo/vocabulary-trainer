import type { ReactNode } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';

type Props = {
  /** ID of the element that names the dialog. */
  labelledBy: string;
  describedBy?: string;
  className?: string;
  onClose(): void;
  children: ReactNode;
};

/** Mount to open. Traps focus, closes on Escape or the backdrop, and restores focus on unmount. */
export function Dialog({ labelledBy, describedBy, className = '', onClose, children }: Props) {
  const ref = useModalDialog<HTMLElement>(true, onClose);
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={ref} tabIndex={-1} className={`dialog ${className}`.trim()} role="dialog" aria-modal="true"
      aria-labelledby={labelledBy} aria-describedby={describedBy}>{children}</section>
  </div>;
}
