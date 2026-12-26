import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Diamond, Download, Share2, X } from 'lucide-react';
import { t, type LangCode } from '@/lib/i18n';
import qrImage from '@/assets/share/legacychain-qr.png';
import './share-app.css';

// A fixed public URL, never the current page, invitation, account or preview URL.
const PUBLIC_URL = 'https://thechainlegacy.com/';

export default function ShareAppDialog({lang,onClose,returnFocusSelector}:{
  lang:LangCode; onClose:()=>void; returnFocusSelector:string;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const link=useRef<HTMLInputElement>(null);
  const titleId=useId();
  const descriptionId=useId();
  const [notice,setNotice]=useState('');
  const canShare=typeof navigator.share==='function';

  useEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    node.showModal();
    return ()=>{
      if(node.open)node.close();
      requestAnimationFrame(()=>{
        if(!document.querySelector('dialog[open]'))document.querySelector<HTMLElement>(returnFocusSelector)?.focus();
      });
    };
  },[returnFocusSelector]);

  async function copyLink(){
    setNotice('');
    try{
      if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(PUBLIC_URL);
      setNotice(t('linkCopied',lang));
    }catch{
      link.current?.focus();
      link.current?.select();
      setNotice(t('shareAppCopyError',lang));
    }
  }

  async function shareLink(){
    setNotice('');
    try{
      await navigator.share({title:'LegacyChain',url:PUBLIC_URL});
    }catch(error){
      if(!(error instanceof DOMException && error.name==='AbortError'))setNotice(t('shareAppShareError',lang));
    }
  }

  return createPortal(
    <dialog ref={dialog} className="share-app-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
      dir={lang==='ar'?'rtl':'ltr'} onCancel={event=>{event.preventDefault();onClose();}}
      onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
      <section className="share-app-card">
        <header className="share-app-header">
          <span className="share-app-brand"><Diamond size={20} aria-hidden="true"/> LegacyChain</span>
          <button type="button" className="share-app-close" aria-label={t('close',lang)} onClick={onClose} autoFocus><X size={22} aria-hidden="true"/></button>
        </header>
        <h2 id={titleId}>{t('shareApp',lang)}</h2>
        <p id={descriptionId}>{t('shareAppScan',lang)}</p>
        <div className="share-app-qr"><img src={qrImage} alt={t('shareAppQRAlt',lang)} width={592} height={592}/></div>
        <input className="share-app-url" ref={link} aria-label={t('shareAppUrl',lang)} value={PUBLIC_URL} readOnly dir="ltr" onFocus={event=>event.target.select()}/>
        <div className="share-app-actions">
          <button type="button" className="share-app-primary" onClick={copyLink}><Copy size={18} aria-hidden="true"/>{t('shareAppCopy',lang)}</button>
          {canShare&&<button type="button" onClick={shareLink}><Share2 size={18} aria-hidden="true"/>{t('shareAppSend',lang)}</button>}
          <a href={qrImage} download="LegacyChain-QR.png"><Download size={18} aria-hidden="true"/>{t('shareAppDownload',lang)}</a>
        </div>
        <p className="share-app-notice" role="status" aria-live="polite">{notice}</p>
        <p className="share-app-public">{t('shareAppPublic',lang)}</p>
      </section>
    </dialog>,document.body
  );
}
