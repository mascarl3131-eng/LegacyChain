import { rememberPreference } from '../lib/preferences';
import { useState } from 'react';
import { Download,Share,X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { useInstallApp } from '@/lib/installApp';
import InstallHelpDialog from './InstallHelpDialog';

export default function InstallAppPrompt(){
  const {page,tab,lang,sideMenuOpen}=useStore();
  const {canInstall,platform,isStandalone,isInstalled,busy,install}=useInstallApp();
  const [dismissed,setDismissed]=useState(()=>{
    try{return localStorage.getItem('legacychain-install-dismissed')==='1';}catch{return false;}
  });
  const [help,setHelp]=useState(false);
  if(import.meta.env.MODE==='demo'||page!=='app'||tab!=='humanity'||dismissed||isStandalone||isInstalled||sideMenuOpen)return null;
  // An iOS user can install manually. Android/desktop fallback remains in
  // the permanent landing/menu action even if the browser never prompts.
  if(!canInstall&&!help&&!busy&&platform!=='ios')return null;
  const close=()=>{setDismissed(true);rememberPreference('legacychain-install-dismissed','1');};
  async function handleClick(){
    const outcome=await install();
    if(outcome==='accepted')close();
    else if(outcome==='help')setHelp(true);
  }
  return <>
    <div className="install-app-prompt" role="region" aria-label={t('installAppTitle',lang)}>
      <button type="button" onClick={close} className="install-close" aria-label={t('close',lang)}><X size={17} aria-hidden="true"/></button>
      <img src="/legacychain-icon.svg" alt=""/>
      <div><strong>{t('installAppTitle',lang)}</strong><span>{t('installAppDesc',lang)}</span></div>
      <button type="button" className="install-action" disabled={busy} onClick={()=>void handleClick()}>
        {platform==='ios'?<Share size={15} aria-hidden="true"/>:<Download size={15} aria-hidden="true"/>}
        {t('installAppBtn',lang)}
      </button>
    </div>
    {help&&<InstallHelpDialog lang={lang} platform={platform} onClose={()=>setHelp(false)} returnFocusSelector=".install-action"/>}
  </>;
}
