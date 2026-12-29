import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../components/Brand';
import { Field, PasswordField } from '../components/Controls';
import { ThemeSelect } from '../components/ThemeSelect';
import { useI18n } from '../i18n';

export function AuthPage({ register = false }: { register?: boolean }) {
  const { user, loading, login, register: createAccount } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const destination = (location.state as { from?: string } | null)?.from ?? '/';

  if (!loading && user) return <Navigate to={destination} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (register) await createAccount(email, password, displayName);
      else await login(email, password);
      navigate(destination, { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('auth.tryAgain'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <header className="auth-bar"><Brand to="/willkommen" /><ThemeSelect compact /></header>
      <form className="auth-card panel" onSubmit={submit}>
        <h1>{t(register ? 'landing.createAccount' : 'landing.signIn')}</h1>
        <div className="field-stack">
          {register && <Field label={t('auth.name')}>
            <input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={80} required />
          </Field>}
          <Field label={t('auth.email')}>
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <PasswordField label={t('auth.password')} autoComplete={register ? 'new-password' : 'current-password'}
            value={password} onChange={(event) => setPassword(event.target.value)} minLength={register ? 10 : 1} maxLength={128} required
            placeholder={register ? t('auth.newPasswordPlaceholder') : undefined} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button primary large wide" disabled={submitting}>
            {t(submitting ? 'auth.working' : register ? 'landing.createAccount' : 'landing.signIn')}
          </button>
        </div>
        <p className="auth-switch">
          {t(register ? 'auth.haveAccount' : 'auth.noAccount')}{' '}
          <Link className="inline-link" to={register ? '/anmelden' : '/registrieren'} state={location.state} onClick={() => setError('')}>
            {t(register ? 'landing.signIn' : 'landing.createAccount')}
          </Link>
        </p>
      </form>
    </main>
  );
}
