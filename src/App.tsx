import { lazy, Suspense, useEffect, useRef } from 'react';
import { useStore } from './lib/store';
import { supabase } from './lib/supabase';
import { t } from './lib/i18n';
import OnboardingPage from './pages/OnboardingPage';
import LandingPage from './pages/LandingPage';
import ThemeChoicePage from './pages/ThemeChoicePage';
import Notification from './components/Notification';
import NebulaBackground from './components/NebulaBackground';
import UpgradeModal from './components/UpgradeModal';
import InviteModal from './components/InviteModal';

const AppPage = lazy(() => import('./pages/AppPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function signedInPage() {
  return localStorage.getItem('legacychain-theme-confirmed') === '1' ? 'app' : 'theme';
}

function App() {
  const { page, loading, session, user, setPage, setActiveFamilyId, showNotif, lang } = useStore();
  const acceptedFamilyInvite = useRef<string | null>(null);

  // Handle OAuth callback hash from Supabase
  useEffect(() => {
    const handleAuthCallback = async () => {
      const hash = window.location.hash;
      if (hash && hash.includes('access_token')) {
        // Supabase automatically handles the hash
        const { data, error } = await supabase.auth.getSession();
        if (data.session) {
          window.location.hash = ''; // Clean the hash
        }
        if (error) {
          console.error('Erreur auth:', error);
        }
      }
    };
    handleAuthCallback();
  }, []);

  // Auto-redirect: if logged in, go to app; if not, go to landing
  useEffect(() => {
    if (!loading) {
      if (session && user && page === 'landing') {
        setPage(signedInPage());
      }
    }
  }, [loading, session, user, page, setPage]);

  // Onboarding only on first visit (no session)
  useEffect(() => {
    if (!loading && !session && !user) {
      const seen = localStorage.getItem('legacychain-onboarding');
      if (!seen) {
        setPage('onboarding');
      } else {
        setPage('landing');
      }
    }
  }, [loading, session, user, setPage]);

  useEffect(() => {
    if (!session) return;
    const current = new URLSearchParams(window.location.search);
    const params = current.has('familyInvite') ? current : new URLSearchParams(sessionStorage.getItem('legacychain-pending-invite') || '');
    const token = params.get('familyInvite');
    const joinedFromWhatsApp = params.get('joinSource') === 'whatsapp';
    if (!token || acceptedFamilyInvite.current === token) return;
    acceptedFamilyInvite.current = token;
    sessionStorage.removeItem('legacychain-pending-invite');
    fetch('/api/families', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'accept', token }),
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || t('familyActionError', lang));
      if (data.familyId) setActiveFamilyId(data.familyId);
      setPage(signedInPage());
      showNotif(t(joinedFromWhatsApp ? 'familyJoinedWhatsAppSuccess' : 'familyJoinedSuccess', lang), '#00FFD1');
      window.history.replaceState({}, '', window.location.pathname);
    }).catch(reason => {
      acceptedFamilyInvite.current = null;
      showNotif(reason.message, '#FF6B6B');
    });
  }, [lang, session, setActiveFamilyId, setPage, showNotif]);

  useEffect(() => {
    if (loading) return;
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname === '/admin' || params.get('admin') === '1') {
      setPage('admin');
    }
  }, [loading, setPage]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (import.meta.env.MODE === 'demo') return;
    const source = params.get('src') || params.get('utm_source') || '';
    const payload = {
      action: 'trackVisit',
      path: window.location.pathname,
      referrer: document.referrer ? new URL(document.referrer).origin : '',
      source,
    };

    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/admin-premium-preview', blob);
      return;
    }

    fetch('/api/admin-premium-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  if (loading) {
    return (
      <div style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#050510',
        color: '#00FFD1',
        fontFamily: "'Cinzel',serif",
        fontSize: '1.2rem',
        zIndex: 9999,
      }}>
        <div>Chargement...</div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      {page !== 'landing' && <NebulaBackground />}
      {page === 'onboarding' && <OnboardingPage />}
      {page === 'landing' && <LandingPage />}
      {page === 'theme' && <ThemeChoicePage />}
      <Suspense fallback={<progress aria-label="Loading" />}>
      {page === 'app' && <AppPage />}
      {page === 'admin' && <AdminPage />}
      </Suspense>
      <UpgradeModal />
      <InviteModal />
      <Notification />
    </div>
  );
}

export default App;
