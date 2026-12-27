import { useOnline } from '../lib/connectivity';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { readFamilyCloud, recoverSession } from '@/lib/sessionRecovery';
import { t } from '@/lib/i18n';
import { getDemoMsgs, getDemoHumanity } from '@/lib/data';
import AppNav from '@/components/AppNav';
import WorkspaceNav from '@/components/WorkspaceNav';
import WorkspaceIntro from '@/components/WorkspaceIntro';
import SideMenu from '@/components/SideMenu';
import BottomTicker from '@/components/BottomTicker';
import MobileTabBar from '@/components/MobileTabBar';
import InstallAppPrompt from '@/components/InstallAppPrompt';
import BugReportModal from '@/components/BugReportModal';

const FamilyLegacyTab = lazy(() => import('@/tabs/FamilyLegacyTab'));
const TreeTab = lazy(() => import('@/tabs/TreeTab'));
const OriginsTab = lazy(() => import('@/tabs/OriginsTab'));
const LifeJourneyTab = lazy(() => import('@/tabs/LifeJourneyTab'));
const ChallengesTab = lazy(() => import('@/tabs/ChallengesTab'));
const BookTab = lazy(() => import('@/tabs/BookTab'));
const HumanityTab = lazy(() => import('@/tabs/HumanityTab'));

const TABS: Record<string, React.FC> = {
  chain: FamilyLegacyTab,
  tree: TreeTab,
  origins: OriginsTab,
  journey: LifeJourneyTab,
  mural: FamilyLegacyTab,
  challenges: ChallengesTab,
  book: BookTab,
  humanity: HumanityTab,
};

export default function AppPage() {
  const online = useOnline();
  const { page, tab, user, session, lang, familyName, activeFamilyId, msgs, hMsgs, setActiveFamilyId, setMsgs, setHMsgs, showNotif } = useStore();
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const scrollRegion = useRef<HTMLElement>(null);
  useEffect(() => { scrollRegion.current?.scrollTo({top:0,behavior:'instant'}); }, [tab]);

  useEffect(() => {
    if (page === 'app' && user) {
      if (!session && !msgs.length) setMsgs(getDemoMsgs(lang));
      if (!hMsgs.length) setHMsgs(getDemoHumanity(lang));

    }
  }, [hMsgs.length, lang, msgs.length, page, session, setHMsgs, setMsgs, user]);

  useEffect(() => {
    if (page !== 'app' || !session || !online) return;
    let active = true;
    const controller = new AbortController();
    let lastNotice = 0;
    let retryAfter = 0;
    let authRejected = false;
    const headers = { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' };

    const loadCloudFamily = async () => {
      const familiesResponse = await readFamilyCloud('/api/families', session, { signal: controller.signal });
      authRejected = familiesResponse.status === 401;
      const familiesData = await familiesResponse.json().catch(() => ({}));
      if (!active || !navigator.onLine) return;
      if (!familiesResponse.ok || !Array.isArray(familiesData.families)) throw new Error(familiesData.error || 'Family loading failed');

      const families = Array.isArray(familiesData.families) ? familiesData.families : [];
      const activeFamilyIsAvailable = activeFamilyId && families.some((item: { family?: { id?: string } }) => item.family?.id === activeFamilyId);
      let familyId = activeFamilyIsAvailable ? activeFamilyId : families[0]?.family?.id;
      if (!familyId) {
        const createResponse = await fetch('/api/families', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'create', name: familyName || user?.last || 'My family' }),
        });
        const created = await createResponse.json().catch(() => ({}));
        if (createResponse.status === 401) {
          authRejected = true;
          // Do not automatically replay a family creation.
          await recoverSession(session);
        }
        if (!createResponse.ok) throw new Error(created.error || 'Family creation failed');
        familyId = created.family.id;
      }
      if (!active) return;
      setActiveFamilyId(familyId);
      if (familyId !== activeFamilyId) return;

      const messagesResponse = await readFamilyCloud(`/api/family-messages?familyId=${encodeURIComponent(familyId)}`, session, { signal: controller.signal });
      authRejected = messagesResponse.status === 401;
      const messagesData = await messagesResponse.json().catch(() => ({}));
      if (!messagesResponse.ok) throw new Error(messagesData.error || 'Message loading failed');
      if (active) {
        setMsgs(messagesData.messages || []);
        lastNotice = 0;
        retryAfter = 0;
      }
    };

    let busy = false;
    const runLoad = async () => {
      if (busy || !navigator.onLine || Date.now() < retryAfter) return;
      busy = true;
      authRejected = false;
      try { await loadCloudFamily(); }
      catch (error) {
        if (!active || !navigator.onLine) return;
        if (authRejected) retryAfter = Date.now() + 30_000;
        // Avoid repeating the same notification every five seconds.
        if (Date.now() - lastNotice >= 60_000) {
          lastNotice = Date.now();
          console.warn('Family synchronization:', authRejected ? 'Authentication required' : 'Temporarily unavailable');
          showNotif(t(authRejected ? 'familySessionError' : 'familyCloudError', lang), '#FF6B6B');
        }
      } finally { busy = false; }
    };
    void runLoad();
    const timer = window.setInterval(() => void runLoad(), 5000);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [activeFamilyId, familyName, lang, online, page, session, setActiveFamilyId, setMsgs, showNotif, user?.last]);

  if (page !== 'app') return null;

  const TabComponent = TABS[tab] || HumanityTab;

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <AppNav onReport={() => setBugReportOpen(true)} />
      <WorkspaceNav />
      <SideMenu />

       <main
        ref={scrollRegion} className="app-scroll-region"
        style={{
          position: 'fixed',
          top: 46,
          left: 0,
          right: 0,
          bottom: 28,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          zIndex: 10,
        }}
      >
        <div className="app-content-frame" data-tab={tab} style={{ maxWidth: tab === 'tree' ? 1120 : tab === 'book' ? 760 : 520, margin: '0 auto', padding: '1rem' }}>
          <WorkspaceIntro key={session ? 'member' : 'guest'} />
          <Suspense fallback={<progress aria-label="Loading" />}><TabComponent key={JSON.stringify([session?.user.id, activeFamilyId])} /></Suspense>
        </div>
      </main>

      <BottomTicker />
      <MobileTabBar />
      <InstallAppPrompt />
      {bugReportOpen && <BugReportModal key={session?.user.id ?? 'guest'} open onClose={() => setBugReportOpen(false)} />}
    </div>
  );
}
