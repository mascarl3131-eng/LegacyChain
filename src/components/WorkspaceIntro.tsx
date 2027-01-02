import { useState } from 'react';
import { ArrowUpRight, Route, Link2, Network, UserPlus, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { rememberPreference } from '@/lib/preferences';

const KEY = 'legacychain-workspace-intro-v1';
const actions = [
  { id: 'chain', label:'navFamilyLegacy', desc:'featureChainDesc', icon:Link2 },
  { id: 'tree', label:'navTree', desc:'featureTreeDesc', icon:Network },
  { id: 'journey', label:'lifeJourneyTab', desc:'lifeJourneySubtitle', icon:Route },
] as const;

export default function WorkspaceIntro(){
  const { lang, user, session, tab, setTab, setInviteOpen } = useStore();
  const preferenceKey = KEY + (session ? '-member' : '-guest');
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === '1'; } catch { return false; }
  });
  if(dismissed || tab !== 'humanity') return null;
  const dismiss = () => { setDismissed(true); rememberPreference(preferenceKey,'1'); };
  return (
    <section className="workspace-intro" aria-label={t('welcome',lang)}>
      <button className="workspace-dismiss" type="button" aria-label={t('close',lang)} onClick={dismiss}><X size={20}/></button>
      <div className="workspace-intro-copy">
        <span className="workspace-eyebrow">LEGACYCHAIN</span>
        <h2>{t('welcome',lang)}{user?.first ? ', '+user.first : ''}</h2>
        <p>{session && lang === 'fr' ? 'Quel souvenir aimerais-tu transmettre à ta famille ?'
          : session && lang === 'en' ? 'Which memory would you like to pass on to your family?'
          : t(session ? 'landingSub' : 'guestModeDesc',lang)}</p>
      </div>
      <div className="workspace-intro-actions">
        {(session ? actions.slice(0,2) : actions).map(({id,label,desc,icon:Icon}) => <button key={id} type="button" style={id==='chain' ? {borderColor:'var(--menu-active)', borderWidth:2} : undefined} onClick={() => {dismiss();setTab(id);}}>
          <Icon aria-hidden="true" size={21} strokeWidth={1.65}/>
          <div title={t(desc,lang)}><strong>{t(label,lang)}</strong><small>{t(desc,lang)}</small></div>
          <ArrowUpRight aria-hidden="true" size={15}/>
        </button>)}
        {session && <button type="button" onClick={() => {dismiss();setInviteOpen(true);}}><UserPlus aria-hidden="true" size={21}/><div><strong>{t('inviteBtn',lang)}</strong><small>{t('inviteDesc',lang)}</small></div><ArrowUpRight size={15} aria-hidden="true"/></button>}
      </div>
    </section>
  );
}
