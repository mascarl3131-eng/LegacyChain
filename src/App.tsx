import { BookSync } from './lib/bookSync';
import { MessageSync } from './lib/messageSync';
import { FamilySync } from './lib/familySync';
import { useOnline } from './lib/connectivity';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useStore } from './lib/store';
import { supabase } from './lib/supabase';
import { t } from './lib/i18n';
import OnboardingPage from './pages/OnboardingPage';
import LandingPage from './pages/LandingPage';

import Notification from './components/Notification';
import NebulaBackground from './components/NebulaBackground';



const AppPage = lazy(() => import('./pages/AppPage'));
const ThemeChoicePage = lazy(() => import('./pages/ThemeChoicePage'));
const UpgradeModal = lazy(() => import('./components/UpgradeModal'));
const InviteModal = lazy(() => import('./components/InviteModal'));
const ImmersiveReader = lazy(() => import('./components/ImmersiveReader'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

function signedInPage() {
  return localStorage.getItem('legacychain-theme-confirmed') === '1' ? 'app' : 'theme';
}

function App() {
  const online = useOnline();
  const { page, loading, session, user, setPage, setActiveFamilyId, showNotif, lang, inviteOpen, upgradeOpen, immersiveMsg } = useStore();
  const acceptedFamilyInvite = useRef<string | null>(null);
  const [navigation, setNavigation] = useState(0);
  useEffect(() => {
    const changed = () => setNavigation(n => n + 1);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);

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
    if (!session || !online) return;
    const params = new URLSearchParams(sessionStorage.getItem('legacychain-pending-invite') || '');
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
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id !== session.user.id || acceptedFamilyInvite.current !== token) return;
      if (!response.ok) throw new Error(data.error || t('familyActionError', lang));
      if (data.familyId) setActiveFamilyId(data.familyId);
      setPage(signedInPage());
      showNotif(t(joinedFromWhatsApp ? 'familyJoinedWhatsAppSuccess' : 'familyJoinedSuccess', lang), '#00FFD1');
      window.history.replaceState({}, '', window.location.pathname);
    }).catch(reason => {
      acceptedFamilyInvite.current = null;
      showNotif(reason.message, '#FF6B6B');
    });
  }, [lang, online, session, setActiveFamilyId, setPage, showNotif, navigation]);

  useEffect(() => {
    if (loading) return;
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname === '/admin' || params.get('admin') === '1') {
      setPage('admin');
    }
  }, [loading, setPage]);

  useEffect(() => {
    if (import.meta.env.MODE === 'demo') return;
    try {
      if (localStorage.getItem('legacychain-audience-v1') !== 'yes') return;
    } catch { return; }
    const params = new URLSearchParams(window.location.search);
    const campaign = params.get('src') || params.get('utm_source') || '';
    const source = /^[a-z0-9_-]{1,40}$/i.test(campaign) ? campaign : '';
    const referrer = document.referrer && URL.canParse(document.referrer) ? new URL(document.referrer) : null;
    const payload = {
      action: 'trackVisit',
      path: window.location.pathname === '/admin' ? '/admin' : '/',
      referrer: referrer?.protocol === 'https:' ? referrer.origin : '',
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
        background: 'var(--void)',
        color: 'var(--amber)',
        fontFamily: 'var(--display-font)',
        fontSize: '1.2rem',
        zIndex: 9999,
      }}>
        <div>Chargement...</div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
      {page !== 'landing' && page !== 'onboarding' && <NebulaBackground />}
      {page === 'onboarding' && <OnboardingPage />}
      {page === 'landing' && <LandingPage />}

      <Suspense fallback={<progress aria-label="Loading" />}>
      {page === 'theme' && <ThemeChoicePage />}
      {page === 'app' && <AppPage />}
      {page === 'admin' && <AdminPage />}
      </Suspense>
      <Suspense fallback={<div className="premium-lazy-status" role="status" aria-label="Loading"><progress /></div>}>
        {upgradeOpen && <UpgradeModal />}
        {inviteOpen && <InviteModal key={session?.user.id ?? 'guest'} />}
        {page === 'app' && immersiveMsg && <ImmersiveReader />}
      </Suspense>
      <BookSync />
      <MessageSync />
      <FamilySync />
      {!online && <div role="status" style={{position:'fixed', bottom:'max(5rem, env(safe-area-inset-bottom))', left:'50%', transform:'translateX(-50%)', zIndex:9999, background:'#292313', color:'#ffda86', padding:'.45rem .9rem', borderRadius:20, fontSize:13, pointerEvents:'none', whiteSpace:'nowrap'}}>
        {lang === 'fr' ? 'Hors connexion · synchronisation en pause' : 'Offline · sync paused'}
      </div>}
      <Notification />
    </div>
  );
}

export default App;
