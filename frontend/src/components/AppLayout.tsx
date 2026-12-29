import {
  BarChart3,
  BookOpen,
  ChevronRight,
  Database,
  House,
  Languages,
  Layers,
  LogOut,
} from 'lucide-react';
import { NavLink, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { Brand } from './Brand';
import { PageHeader } from './Headers';
import { useI18n } from '../i18n';
import { initials } from '../lib/initials';

/** `short` labels fit five equal tabs on the narrowest phones in every language. */
const navigation = [
  { label: 'nav.home', short: 'nav.home', href: '/', icon: House },
  { label: 'nav.learn', short: 'nav.learn', href: '/lernen', icon: Layers },
  { label: 'nav.cards', short: 'nav.cardsShort', href: '/vokabeln', icon: BookOpen },
  { label: 'verbs.nav', short: 'nav.verbsShort', href: '/verben', icon: Languages },
  { label: 'nav.progress', short: 'nav.progress', href: '/fortschritt', icon: BarChart3 },
] as const;

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { language, t } = useI18n();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [params] = useSearchParams();
  const verbQuery = params.get('deck') ? `?deck=${encodeURIComponent(params.get('deck')!)}` : '';

  // New pages start at the top. The browser restores the position on Back.
  useEffect(() => {
    if (navigationType !== 'POP') document.documentElement.scrollTop = 0;
  }, [location.pathname]);

  if (!user) return null;

  return (
    <div className="app-frame">
      <a className="skip-link" href="#content">{t('nav.skip')}</a>
      <aside className="sidebar">
        <Brand />
        <nav className="side-nav" aria-label={t('nav.main')}>
          {navigation.map(({ label, href, icon: Icon }) => (
            <NavLink key={href} to={href} end={href === '/'}>
              <Icon aria-hidden="true" />
              {t(label)}
            </NavLink>
          ))}
          {user.role === 'admin' && <NavLink to="/admin"><Database aria-hidden="true" />{t('nav.admin')}</NavLink>}
        </nav>
        <div className="account-nav">
          <NavLink className="account-link" to="/einstellungen">
            <span className="avatar" aria-hidden="true">{initials(user.display_name, language)}</span>
            <span className="account-copy">
              <strong>{user.display_name}</strong>
              <small>{t('nav.settings')}</small>
            </span>
            <ChevronRight aria-hidden="true" />
          </NavLink>
          <button className="logout-button" type="button" onClick={() => void logout()}>
            <LogOut aria-hidden="true" /> {t('nav.logout')}
          </button>
        </div>
      </aside>

      <header className="mobile-header">
        <Brand />
        <div className="mobile-actions">
          {user.role === 'admin' && <NavLink to="/admin" aria-label={t('nav.admin')}><Database aria-hidden="true" /></NavLink>}
          {/* The visible initials stay part of the name, for voice control. */}
          <NavLink to="/einstellungen">
            <span className="avatar">{initials(user.display_name, language)}</span>{' '}
            <span className="sr-only">{t('nav.openSettings')}</span>
          </NavLink>
        </div>
      </header>

      <div className="app-content" id="content" tabIndex={-1}>
        {location.pathname.startsWith('/verben') && <div className="section-header">
          <PageHeader title={t('verbs.title')} />
          <nav className="tabs" aria-label={t('verbs.title')}>
            <NavLink to={`/verben${verbQuery}`} end>{t('learn.overview')}</NavLink>
            <NavLink to={`/verben/lernen${verbQuery}`}>{t('nav.learn')}</NavLink>
            <NavLink to={`/verben/vokabeln${verbQuery}`}>{t('nav.verbsShort')}</NavLink>
            <NavLink to={`/verben/fortschritt${verbQuery}`}>{t('nav.progress')}</NavLink>
          </nav>
        </div>}
        {children}
      </div>

      <nav className="bottom-nav" aria-label={t('nav.mobile')}>
        {navigation.map(({ short, href, icon: Icon }) => (
          <NavLink key={href} to={href} end={href === '/'}>
            <Icon aria-hidden="true" />
            <span>{t(short)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
