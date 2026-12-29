import { ChevronDown, Eye, EyeOff, Search, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { useI18n } from '../i18n';

export function Select({ compact = false, children, ...props }: ComponentProps<'select'> & { compact?: boolean }) {
  return <span className={compact ? 'select compact' : 'select'}>
    <select {...props}>{children}</select>
    <ChevronDown aria-hidden="true" />
  </span>;
}

type FieldProps = {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  /** Reference this from the control's aria-describedby when there is a hint. */
  hintId?: string;
  className?: string;
};

export function Field({ label, children, hint, hintId, className = '' }: FieldProps) {
  return <div className={`field ${className}`.trim()}>
    <label><span className="field-label">{label}</span>{children}</label>
    {hint && <p className="field-hint" id={hintId}>{hint}</p>}
  </div>;
}

type SearchFieldProps = {
  value: string;
  onChange(value: string): void;
  label: string;
  placeholder?: string;
  maxLength?: number;
};

export function SearchField({ value, onChange, label, placeholder = label, maxLength }: SearchFieldProps) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  return <div className="input-group">
    <Search aria-hidden="true" />
    <input ref={input} type="text" enterKeyHint="search" autoComplete="off" aria-label={label} placeholder={placeholder}
      maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
    {value && <button type="button" className="input-action" aria-label={t('common.clearSearch')}
      onClick={() => { onChange(''); input.current?.focus(); }}><X /></button>}
  </div>;
}

export function PasswordField({ label, ...props }: Omit<ComponentProps<'input'>, 'type' | 'id'> & { label: string }) {
  const { t } = useI18n();
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="field">
    <label className="field-label" htmlFor={id}>{label}</label>
    <div className="input-group">
      <input {...props} id={id} type={visible ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} />
      <button type="button" className="input-action" onClick={() => setVisible(!visible)}
        aria-label={t(visible ? 'auth.hidePassword' : 'auth.showPassword')}>{visible ? <EyeOff /> : <Eye />}</button>
    </div>
  </div>;
}
