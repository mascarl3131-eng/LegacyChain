import { rememberPreference } from './preferences';
import { draftStorage } from './vault';
import React, { createContext, useContext, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useOnline } from './connectivity';
import { sessionKey, supabase } from './supabase';
import { readFamilyCloud, recoverSession } from './sessionRecovery';
import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import type { LangCode } from './i18n';
import { t, getPreferredLanguage, isLanguageReady, loadLanguage } from './i18n';
import type { Message, HumanityMessage, Challenge, OriginRow } from './data';
import { getDemoMsgs, getDemoHumanity, getChallenges, localizeGuestMessages } from './data';

export type TabName = 'chain' | 'tree' | 'origins' | 'journey' | 'mural' | 'challenges' | 'book' | 'humanity';
export type PageName = 'onboarding' | 'landing' | 'theme' | 'app' | 'admin';
export type ThemeName = 'heritage' | 'paper';

const FOUNDER_PREMIUM_EMAILS = new Set(['mascarl3131@gmail.com']);
const confirmedEmail = (user: SupabaseUser) => user.email_confirmed_at ? user.email : undefined;
const SUPPORTED_THEMES: ThemeName[] = ['heritage', 'paper'];

function getInitialLanguage(): LangCode {
  const preferred = getPreferredLanguage();
  return isLanguageReady(preferred) ? preferred : 'en';
}

function getInitialTheme(): ThemeName {
  const saved = localStorage.getItem('legacychain-theme');
  const confirmed = localStorage.getItem('legacychain-theme-confirmed') === '1';
  if (saved === 'paper' && !confirmed) {
    rememberPreference('legacychain-theme', 'heritage');
    return 'heritage';
  }
  return saved && SUPPORTED_THEMES.includes(saved as ThemeName) ? saved as ThemeName : 'heritage';
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const saved = draftStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown) {
  try {
    draftStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local storage can fail in private browsing or full storage; cloud sync still works when signed in.
  }
}

interface User {
  name: string;
  first: string;
  last: string;
  email?: string;
  avatar?: string;
  fb: boolean;
}

interface AppState {
  page: PageName;
  tab: TabName;
  lang: LangCode;
  theme: ThemeName;
  user: User | null;
  session: Session | null;
  premium: boolean;
  premiumPreview: boolean;
  premiumLoading: boolean;
  premiumCheckoutLoading: boolean;
  premiumCheckoutError: string | null;
  familyName: string;
  activeFamilyId: string | null;
  familyVerified: boolean;
  emo: string;
  hEmo: string;
  msgs: Message[];
  hMsgs: HumanityMessage[];
  challenges: Challenge[];
  bookData: Record<string, string>;
  chapter: number;
  pacte: boolean;
  originRows: OriginRow[];
  sideMenuOpen: boolean;
  inviteOpen: boolean;
  upgradeOpen: boolean;
  immersiveMsg: Message | null;
  showSubmitAnim: boolean;
  notif: { msg: string; color: string } | null;
  loading: boolean;
}

interface AppActions {
  setPage: (p: PageName) => void;
  setTab: (t: TabName) => void;
  setLang: (l: LangCode) => void;
  setTheme: (t: ThemeName) => void;
  setUser: (u: User | null) => void;
  purchasePremium: () => Promise<void>;
  refreshPremium: () => Promise<void>;
  setPremiumPreview: (enabled: boolean) => Promise<boolean>;
  setFamilyName: (f: string) => void;
  setActiveFamilyId: (id: string | null) => void;
  setEmo: (e: string) => void;
  setHEmo: (e: string) => void;
  addMsg: (m: Message) => void;
  setMsgs: (m: Message[]) => void;
  addHMsg: (m: HumanityMessage) => void;
  setHMsgs: (m: HumanityMessage[]) => void;
  setChallenges: (c: Challenge[]) => void;
  setBookData: (d: Record<string, string>, persist?: boolean) => void;
  setChapter: (c: number) => void;
  setPacte: (p: boolean) => void;
  setOriginRows: (o: OriginRow[]) => void;
  setSideMenuOpen: (o: boolean) => void;
  setInviteOpen: (o: boolean) => void;
  setUpgradeOpen: (o: boolean) => void;
  setImmersiveMsg: (m: Message | null) => void;
  setShowSubmitAnim: (s: boolean) => void;
  showNotif: (msg: string, color?: string) => void;
  login: (name: string, fb: boolean) => void;
  loginWithGoogle: (credential?: string) => Promise<void>;
  loginWithFacebook: () => Promise<void>;
  logout: () => Promise<void>;
}

const StoreContext = createContext<(AppState & AppActions) | null>(null);

// Scope local drafts before rendering, including the first frame after a family switch.
function useScopedDraft<T>(key: string, fallback: T) {
  const [draft, setDraft] = useState(() => ({key, value: readLocalJson(key, fallback)}));
  const value = draft.key === key ? draft.value : readLocalJson(key, fallback);
  const update = useCallback((next: T, persist = true) => {
    if (persist) writeLocalJson(key, next);
    setDraft({key, value: next});
  }, [key]);
  return [value, update] as const;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [page, setPage] = useState<PageName>('landing');
  const [tab, setTab] = useState<TabName>('humanity');
  const navigationAccount = useRef<string | null>(null);
  const [lang, setLangState] = useState<LangCode>(getInitialLanguage);
  const languageRequest = useRef(0);
  const [theme, setThemeState] = useState<ThemeName>(getInitialTheme);
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [premiumOwner, setPremiumOwner] = useState<string | null>(null);
  const premium = !!session && premiumOwner === session.user.id;
  const premiumRead = React.useRef(0);
  const [retryPremium, setRetryPremium] = useState(false);
  const [previewOwner, setPreviewOwner] = useState<string | null>(null);
  const premiumPreview = !!session && previewOwner === session.user.id;
  const [premiumLoading, setPremiumLoading] = useState(false);
  const [premiumCheckoutLoading, setPremiumCheckoutLoading] = useState(false);
  const [premiumCheckoutError, setPremiumCheckoutError] = useState<string | null>(null);
  const online = useOnline();
  const [familyName, setFamilyName] = useState('Doe');
  const [selected, setSelected] = useScopedDraft<string | null>('legacychain-active-family-' + (session?.user.id ?? 'guest'), null);
  const activeFamilyId = session ? selected : null;
  const [verified, setVerified] = useState<{scope:string; session:Session} | null>(null);
  const [emo, setEmo] = useState('hope');
  const [hEmo, setHEmo] = useState('hope');
  const messageScope = session ? JSON.stringify([session.user.id, activeFamilyId]) : 'guest';
  const familyVerified = online && !!activeFamilyId && verified?.session === session && verified?.scope === messageScope;
  const [messageState, setMessageState] = useState<{scope: string; items: Message[]}>({scope: 'guest', items: []});
  const msgs = useMemo(() => messageState.scope !== messageScope ? [] : session ? messageState.items : localizeGuestMessages(messageState.items,lang),[messageState,messageScope,session,lang]);
  const setMsgs = useCallback((items: Message[]) => {
    setMessageState({scope: messageScope, items});
  }, [messageScope]);
  const [hMsgs, setHMsgs] = useState<HumanityMessage[]>(() => readLocalJson('legacychain-humanity-msgs', [] as HumanityMessage[]));
  const [challenges, setChallenges] = useScopedDraft<Challenge[]>('legacychain-challenges-' + messageScope, getChallenges());
  const [bookData, setBookData] = useScopedDraft<Record<string, string>>(`legacychain-book-${messageScope}`, {});
  const [chapter, setChapter] = useState(() => readLocalJson('legacychain-book-chapter', 0));
  const [pacte, setPacte] = useScopedDraft('legacychain-pacte-' + messageScope, false);
  const [originRows, setOriginRows] = useScopedDraft<OriginRow[]>(`legacychain-origins-${messageScope}`, session ? [] : [
    { c: 'France', p: 40 },
    { c: 'Senegal', p: 35 },
    { c: 'Vietnam', p: 25 },
  ]);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [reader, setReader] = useState<{scope: string; message: Message | null} | null>(null);
  const immersiveMsg = reader?.scope === messageScope ? reader.message : null;
  const setImmersiveMsg = useCallback((message: Message | null) => setReader({scope: messageScope, message}), [messageScope]);
  const [showSubmitAnim, setShowSubmitAnim] = useState(false);
  const [notif, setNotif] = useState<{ msg: string; color: string } | null>(null);
  useEffect(() => {
    const preferred = getPreferredLanguage();
    if (!isLanguageReady(preferred)) {
      const message = { msg: t('languageLoadError', 'en'), color: '#FF6B6B' };
      setNotif(message);
      const timer = window.setTimeout(() => setNotif(current => current === message ? null : current), 5000);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const syncUserFromSupabase = useCallback((sbUser: SupabaseUser) => {
    // Enter on Humanity once per account session, not on every token refresh.
    const accountChanged = navigationAccount.current !== sbUser.id;
    if (accountChanged) {
      navigationAccount.current = sbUser.id;
      setTab('humanity');
    }
    const name = sbUser.user_metadata?.full_name || sbUser.email?.split('@')[0] || 'User';
    const pts = name.trim().split(' ');
    setUser({
      name: name.trim(),
      first: pts[0],
      last: pts[pts.length - 1] || 'Doe',
      email: sbUser.email,
      avatar: sbUser.user_metadata?.avatar_url,
      fb: sbUser.app_metadata?.provider === 'facebook',
    });
    if (accountChanged) setFamilyName(pts[pts.length - 1] || 'Doe');
  }, []);

  const loadPremium = useCallback(async (userId: string, email?: string | null, background = false) => {
    if (!navigator.onLine) return false;
    const read = ++premiumRead.current;
    setRetryPremium(false);
    if (!background) setPremiumLoading(true);
    if (email && FOUNDER_PREMIUM_EMAILS.has(email.toLowerCase())) {
      setPremiumOwner(userId);
      setPremiumLoading(false);
      return true;
    }
    try {
      const { data, error } = await supabase
        .from('premium_entitlements')
        .select('status')
        .eq('user_id', userId)
        .eq('product_code', 'legacychain_lifetime')
        .maybeSingle();

      if (error) throw error;
      const active = data?.status === 'active';
      if (read === premiumRead.current) setPremiumOwner(active ? userId : null);
      return active;
    } catch {
      if (read === premiumRead.current) {
        if (navigator.onLine) setPremiumOwner(null);
        setRetryPremium(true);
      }
      return false;
    } finally {
      if (read === premiumRead.current) setPremiumLoading(false);
    }
  }, []);

  // Sync Supabase session
  useEffect(() => {
    let active = true;
    let authEventSeen = false;
    let premiumTimer: number | undefined;
    const sessionTimeout = window.setTimeout(() => {
      if (active) {
        console.warn('Supabase session timed out; continuing without a session.');
        setLoading(false);
      }
    }, 5000);

    supabase.auth.getSession()
      .then(({ data: { session }, error }) => {
        if (!active || authEventSeen) return;
        if (error) {
          console.error('Unable to restore Supabase session:', error.message);
          return;
        }
        setSession(session);
        if (session?.user) {
          syncUserFromSupabase(session.user);
          void loadPremium(session.user.id, confirmedEmail(session.user));
        } else {
          setPremiumOwner(null);
        }
      })
      .catch((error: unknown) => {
        console.error('Unable to restore Supabase session:', error);
      })
      .finally(() => {
        if (active) {
          window.clearTimeout(sessionTimeout);
          setLoading(false);
        }
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      authEventSeen = true;
      window.clearTimeout(premiumTimer);
      window.clearTimeout(sessionTimeout);
      setLoading(false);
      if (!session) navigationAccount.current = null;
      setSession(session);
      if (session?.user) {
        syncUserFromSupabase(session.user);
        // Never start another Supabase request inside its auth callback lock.
        premiumTimer = window.setTimeout(() => {
          if (active) void loadPremium(session.user.id, confirmedEmail(session.user));
        }, 0);
      } else {
        ++premiumRead.current;
        setPremiumLoading(false);
        setPreviewOwner(null);
        setUser(null);
        setPremiumOwner(null);
      }
    });

    return () => {
      active = false;
      window.clearTimeout(sessionTimeout);
      window.clearTimeout(premiumTimer);
      subscription.unsubscribe();
    };
  }, [loadPremium, syncUserFromSupabase]);

  // Mobile browsers can pause the SDK's foreground refresh timer. On resume
  // or reconnect, refresh a session nearing expiry without reloading the UI.
  useEffect(() => {
    if (!session) return;
    const resume = () => {
      if (document.hidden || !navigator.onLine || !session.expires_at) return;
      if (session.expires_at * 1000 <= Date.now() + 60_000) void recoverSession(session);
    };
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    resume();
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [session]);

  useEffect(() => {
    setVerified(null);
    if (!online || !session?.access_token) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function verify(current: Session) {
      try {
        const response = await readFamilyCloud('/api/families', current, { signal: controller.signal });
        if (response.status === 401) {
          if (!controller.signal.aborted) timer = window.setTimeout(() => void verify(current), 30_000);
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.families)) throw new Error();
        if (controller.signal.aborted) return;
        const family = data.families.find((entry: {family?: {id: string}}) =>
          entry.family?.id === activeFamilyId)?.family ?? data.families[0]?.family;
        const id = family?.id ?? null;
        if (id !== activeFamilyId) setSelected(id);
        if (family?.name) setFamilyName(family.name);
        if (id && id === activeFamilyId) setVerified({scope: messageScope, session: current});
      } catch {
        if (!controller.signal.aborted) timer = window.setTimeout(() => void verify(current), 5000);
      }
    }
    void verify(session);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [activeFamilyId, online, session, messageScope, setSelected]);

  const setLang = useCallback((l: LangCode) => {
    const request = ++languageRequest.current;
    // Do not change the active locale until its strings are ready. A slower,
    // earlier selection must never overwrite a newer choice.
    void loadLanguage(l).then(() => {
      if (request !== languageRequest.current) return;
      setLangState(l);
      rememberPreference('legacychain-language', l);
    }).catch(() => {
      if (request !== languageRequest.current) return;
      const message = { msg: t('languageLoadError', lang), color: '#FF6B6B' };
      setNotif(message);
      window.setTimeout(() => setNotif(current => current === message ? null : current), 5000);
    });
  }, [lang]);

  const setTheme = useCallback((nextTheme: ThemeName) => {
    setThemeState(nextTheme);
    rememberPreference('legacychain-theme', nextTheme);
    rememberPreference('legacychain-theme-confirmed', '1');
    document.documentElement.dataset.theme = nextTheme;
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme === 'paper' ? '#F1F0E9' : '#091424');
  }, [theme]);


  useEffect(() => { writeLocalJson('legacychain-humanity-msgs', hMsgs); }, [hMsgs]);
  useEffect(() => { writeLocalJson('legacychain-book-chapter', chapter); }, [chapter]);

  const showNotif = useCallback((msg: string, color: string = '#00FFD1') => {
    setNotif({ msg, color });
    setTimeout(() => setNotif(null), 2800);
  }, []);

  const setActiveFamilyId = useCallback((id: string | null) => {
    if (id !== activeFamilyId) setSelected(id);
  }, [activeFamilyId, setSelected]);

  const refreshPremium = useCallback(async () => {
    if (!session?.user.id) {
      setPremiumOwner(null);
      return;
    }
    await loadPremium(session.user.id, confirmedEmail(session.user));
  }, [loadPremium, session]);

  const userId = session?.user.id;
  const email = session && confirmedEmail(session.user);
  useEffect(() => {
    if (!userId || (email && FOUNDER_PREMIUM_EMAILS.has(email.toLowerCase()))) return;
    let disposed = false;
    let busy = false;
    let connected = false;
    let lastRead = 0;
    const refresh = async () => {
      if (disposed || !navigator.onLine || document.hidden || busy) return;
      busy = true;
      lastRead = Date.now();
      try { await loadPremium(userId, email, true); }
      finally { busy = false; }
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    // Only paying accounts need a live revocation listener. Recheck after
    // subscribing to cover a refund between the initial read and joining.
    const channel = premium ? supabase.channel('premium-' + userId)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'premium_entitlements', filter: 'user_id=eq.' + userId,
      }, ({ new: row }) => {
        if (disposed || row.user_id !== userId) return;
        if (row.status !== 'active' || row.product_code !== 'legacychain_lifetime') {
          ++premiumRead.current;
          setPremiumLoading(false);
          setPremiumOwner(null);
        } else void refresh();
      })
      .subscribe(status => {
        if (disposed) return;
        connected = status === 'SUBSCRIBED';
        if (connected) void refresh();
      }) : null;
    const timer = premium || retryPremium ? window.setInterval(() => {
      if (!connected || Date.now() - lastRead >= 60000) void refresh();
    }, 5000) : undefined;
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [email, loadPremium, premium, retryPremium, userId]);

  const setPremiumPreview = useCallback(async (enabled: boolean) => {
    if (!session?.access_token) return false;
    try {
      const response = await fetch('/api/admin-premium-preview', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok) return false;
      setPreviewOwner(enabled ? session.user.id : null);
      return true;
    } catch {
      return false;
    }
  }, [session?.access_token, session?.user.id]);

  const purchasePremium = useCallback(async () => {
    if (!navigator.onLine) return showNotif('Connexion Internet requise / Internet required', '#FFBB66');
    setPremiumCheckoutError(null);
    setPremiumCheckoutLoading(true);

    if (!session?.access_token) {
      const message = t('loginForPremium', lang);
      setPremiumCheckoutError(message);
      setPremiumCheckoutLoading(false);
      showNotif(t('loginForPremium', lang), '#FFB347');
      return;
    }

    showNotif(t('checkoutStarting', lang), '#FFB347');
    try {
      const refreshResult = await Promise.race([
        supabase.auth.refreshSession(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      const accessToken = refreshResult?.data.session?.access_token || session.access_token;

      const response = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ accessToken }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409 && data.premium) {
        await refreshPremium();
        setPremiumCheckoutLoading(false);
        setUpgradeOpen(false);
        return;
      }
      if (!response.ok || !data.url) throw new Error(data.error || `Checkout failed (${response.status})`);
      window.location.assign(data.url);
    } catch (error) {
      console.error('Premium checkout:', error);
      const message = error instanceof Error && error.message
        ? `${t('checkoutError', lang)} ${error.message}`
        : t('checkoutError', lang);
      setPremiumCheckoutError(message);
      setPremiumCheckoutLoading(false);
      showNotif(message, '#FF4444');
    }
  }, [lang, refreshPremium, session?.access_token, showNotif]);

  useEffect(() => {
    if (!session) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('checkout');
    const sessionId = params.get('session_id');

    if (checkout === 'cancelled') {
      showNotif(t('checkoutCancelled', lang), '#FFB347');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    if (checkout !== 'success' || !sessionId) return;

    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    // After the initial Stripe checks, watch only the entitlement written by the webhook.
    const watchEntitlement = async () => {
      if (signal.aborted) return;
      const active = !document.hidden && await loadPremium(session.user.id, confirmedEmail(session.user));
      if (signal.aborted) return;
      if (!active) {
        timer = window.setTimeout(() => void watchEntitlement(), 60000);
        return;
      }
      setUpgradeOpen(false);
      showNotif(t('checkoutVerified', lang), '#FFB347');
      window.history.replaceState({}, '', window.location.pathname);
    };
    const verify = async (attempt = 0) => {
      setPremiumLoading(true);
      try {
        const response = await fetch('/api/verify-checkout-session', {
          signal,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ sessionId }),
        });
        if (signal.aborted) return;
        if (response.status === 202 || response.status >= 500) {
          if (attempt === 0) showNotif(t('checkoutPending', lang), '#FFB347');
          if (attempt < 4) timer = window.setTimeout(() => void verify(attempt + 1), 2000 * 2 ** attempt);
          else if (response.status === 202) timer = window.setTimeout(() => void watchEntitlement(), 30000);
          else showNotif(t('checkoutError', lang), '#FF4444');
          return;
        }
        if (!response.ok || !(await response.json()).premium) throw new Error('Verification failed');
        const active = await loadPremium(session.user.id, confirmedEmail(session.user));
        if (signal.aborted) return;
        setUpgradeOpen(false);
        showNotif(t(active ? 'checkoutVerified' : 'checkoutPending', lang), '#FFB347');
        if (!active) {
          timer = window.setTimeout(() => void watchEntitlement(), 5000);
          return;
        }
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        if (!signal.aborted) showNotif(t('checkoutError', lang), '#FF4444');
      } finally {
        if (!signal.aborted) setPremiumLoading(false);
      }
    };
    void verify();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [lang, loadPremium, session, showNotif]);

  const login = useCallback((name: string, fb: boolean) => {
    const pts = name.trim().split(' ');
    const u: User = {
      name: name.trim(),
      first: pts[0],
      last: pts[pts.length - 1] || 'Doe',
      fb,
    };
    setUser(u);
    setFamilyName(pts[pts.length - 1] || 'Doe');
    setTab('humanity');
    setPage('theme');
    setMsgs(getDemoMsgs(lang));
    setHMsgs(getDemoHumanity(lang));
  }, [lang, setMsgs]);

  const loginWithGoogle = useCallback(async (credential?: string) => {
    if (!navigator.onLine) return showNotif('Connexion Internet requise / Internet required', '#FFBB66');
    if (import.meta.env.MODE === 'demo') {
      showNotif(lang === 'fr' ? 'Connexion désactivée dans cette démo.' : 'Sign-in disabled in preview.', '#EDCA87');
      return;
    }
    if (!credential) {
      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: window.location.origin + '/' },
        });
        if (error) throw error;
      } catch {
        showNotif(lang === 'fr' ? 'Connexion Google indisponible. Réessayez.' : 'Google sign-in unavailable. Try again.', '#FF6666');
      }
      return;
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: credential,
    });

    if (error) {
      showNotif('Erreur Google : ' + error.message, '#FF4444');
    }
  }, [lang, showNotif]);

  const loginWithFacebook = useCallback(async () => {
    if (!navigator.onLine) return showNotif('Connexion Internet requise / Internet required', '#FFBB66');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'facebook',
        options: {
          redirectTo: `${window.location.origin}/`,
        },
      });

      if (error) {
        showNotif('Erreur Facebook : ' + error.message, '#FF6B6B');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connexion impossible';
      showNotif('Erreur Facebook : ' + message, '#FF6B6B');
    }
  }, [showNotif]);

  const clearLocalSession = useCallback(() => {
    navigationAccount.current = null;
    setTab('humanity');
    sessionStorage.removeItem('legacychain-pending-invite');
    ++premiumRead.current;
    setPremiumOwner(null);
    setPreviewOwner(null);
    setVerified(null);
    setFamilyName('Doe');
    setUser(null);
    setSession(null);
    setSideMenuOpen(false);
    setInviteOpen(false);
    setUpgradeOpen(false);
    setReader(null);
    setPage('landing');
  }, []);

  useEffect(() => {
    const invalidate = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === null || event.key === sessionKey) && !event.newValue) {
        clearLocalSession();
      }
    };
    window.addEventListener('storage', invalidate);
    return () => window.removeEventListener('storage', invalidate);
  }, [clearLocalSession]);

  const logout = useCallback(async () => {
    const result = navigator.onLine ? await supabase.auth.signOut().catch(() => null) : null;
    if (!result || result.error) {
      for (const suffix of ['', '-user', '-code-verifier']) localStorage.removeItem(sessionKey + suffix);
    }
    clearLocalSession();
    showNotif('👋 Déconnecté', '#00FFD1');
  }, [clearLocalSession, showNotif]);

  const value: AppState & AppActions = {
    page, tab, lang, theme, user, session, premium: premium || premiumPreview, premiumPreview, premiumLoading, premiumCheckoutLoading,
    premiumCheckoutError, familyName, activeFamilyId, familyVerified, emo, hEmo,
    msgs, hMsgs, challenges, bookData, chapter, pacte, originRows,
    sideMenuOpen, inviteOpen, upgradeOpen, immersiveMsg,
    showSubmitAnim, notif, loading,
    setPage, setTab, setLang, setTheme, setUser, purchasePremium, refreshPremium, setPremiumPreview, setFamilyName, setActiveFamilyId,
    setEmo, setHEmo, addMsg: (m) => setMsgs([m, ...msgs]),
    setMsgs, addHMsg: (m) => setHMsgs(prev => [m, ...prev]), setHMsgs,
    setChallenges, setBookData, setChapter, setPacte, setOriginRows,
    setSideMenuOpen, setInviteOpen, setUpgradeOpen,
    setImmersiveMsg, setShowSubmitAnim, showNotif, login,
    loginWithGoogle, loginWithFacebook, logout,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
