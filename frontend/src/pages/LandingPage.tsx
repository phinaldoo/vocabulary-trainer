import { Check } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ThemeSelect } from '../components/ThemeSelect';
import { useI18n } from '../i18n';

export function LandingPage() {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <main className="landing-shell">
      <header className="landing-header"><ThemeSelect compact /></header>
      <section className="hero">
        <div>
          <img className="hero-mark" src="/favicon.svg" alt="" />
          <h1>Vocabulary Trainer</h1>
          <div className="hero-actions">
            <Link className="button primary large" to="/registrieren">{t('landing.createAccount')}</Link>
            <Link className="button secondary large" to="/anmelden">{t('landing.signIn')}</Link>
          </div>
        </div>
        <div className="product-stage" role="img" aria-label={t('landing.previewLabel')}>
          <div className="card-stack">
            <div className="card-face">
              <div className="card-body">
                <strong className="word" lang="fr">bonjour</strong>
                <span className="preview-answer"><Check />{t('landing.previewAnswer')}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
