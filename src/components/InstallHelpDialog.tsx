import { useEffect,useId,useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, Smartphone, Monitor, X } from 'lucide-react';
import { t,type LangCode } from '@/lib/i18n';
import type { InstallPlatform } from '@/lib/installApp';
import './install-app.css';

const instruction:Record<InstallPlatform,string>={
  ios:'installIosHelp',android:'installAndroidHelp',desktop:'installDesktopHelp',mac:'installMacHelp'
};
export default function InstallHelpDialog({lang,platform,onClose,returnFocusSelector}:{
  lang:LangCode;platform:InstallPlatform;onClose:()=>void;returnFocusSelector:string;
}){
  const ref=useRef<HTMLDialogElement>(null);
  const titleId=useId(),descId=useId();
  useEffect(()=>{
    const dialog=ref.current;if(!dialog)return;
    dialog.showModal();
    return()=>{if(dialog.open)dialog.close();requestAnimationFrame(()=>{
      if(!document.querySelector('dialog[open]'))document.querySelector<HTMLElement>(returnFocusSelector)?.focus();
    });};
  },[returnFocusSelector]);
  const Icon=platform==='ios'||platform==='android'?Smartphone:Monitor;
  return createPortal(<dialog ref={ref} className="install-help-dialog" aria-labelledby={titleId} aria-describedby={descId}
    dir={lang==='ar'?'rtl':'ltr'} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="install-help-card">
      <header>
        <span className="install-help-brand"><img src="/legacychain-icon-192.png" alt="" width={40} height={40}/>LegacyChain</span>
        <button type="button" aria-label={t('close',lang)} className="install-help-close" onClick={onClose} autoFocus><X size={21} aria-hidden="true"/></button>
      </header>
      <h2 id={titleId}>{t('installAppTitle',lang)}</h2>
      <p id={descId}>{t('installNoStore',lang)}</p>
      <div className="install-help-instruction"><Icon size={24} aria-hidden="true"/><p>{t(instruction[platform],lang)}</p></div>
      <p className="install-help-note">{t('installBrowserNote',lang)}</p>
      <button type="button" className="install-help-done" onClick={onClose}><Check size={17} aria-hidden="true"/>{t('installDone',lang)}</button>
    </section>
  </dialog>,document.body);
}
