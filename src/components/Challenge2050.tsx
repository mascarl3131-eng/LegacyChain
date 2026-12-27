import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Copy, Download, LockKeyhole, Share2, X } from 'lucide-react';
import {t, type LangCode} from '@/lib/i18n';
import qr from '@/assets/share/legacychain-qr.png';
import './challenge-2050.css';

export const CHALLENGE_YEAR = 2050;
export const CHALLENGE_URL = 'https://thechainlegacy.com/?challenge=2050';
export const challengeAvailable = (year = new Date().getUTCFullYear()) => year < CHALLENGE_YEAR;
export const challengeRequested = () => new URLSearchParams(window.location.search).get('challenge') === '2050';
export function setChallengeRequested() {
  const url = new URL(window.location.href);
  url.searchParams.set('challenge','2050');
  window.history.replaceState(window.history.state,'',url);
}

export function Challenge2050({lang,onStart,disabled=false}: {lang:LangCode;onStart:()=>void;disabled?:boolean}) {
  return <section className="challenge-2050" aria-label={t('challenge2050Title',lang)}>
    <div className="challenge-2050-year" aria-hidden="true"><LockKeyhole size={21}/><b>2050</b></div>
    <div className="challenge-2050-copy"><span>{t('challenge2050Title',lang)}</span><h2>{t('challenge2050Question',lang)}</h2><p>{t('challenge2050Description',lang)}</p></div>
    <button type="button" disabled={disabled} onClick={onStart}>{t('challenge2050Start',lang)}<ArrowRight size={18} aria-hidden="true"/></button>
  </section>;
}

// No content, identity, message ID, invitation or account URL is an input.
// Only the confirmed opening year and the selected interface language are used.
async function makeCard(lang:LangCode,year:number):Promise<Blob> {
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
  const context=canvas.getContext('2d');if(!context)throw Error('Canvas unavailable');const ctx:CanvasRenderingContext2D=context;
  const gold='#d7b16b',cream='#f7edda';
  const gradient=ctx.createLinearGradient(0,0,1080,1350);gradient.addColorStop(0,'#192b39');gradient.addColorStop(.58,'#101f2b');gradient.addColorStop(1,'#08131b');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1350);
  ctx.strokeStyle='#a17f48';ctx.lineWidth=2;ctx.strokeRect(36,36,1008,1278);ctx.strokeStyle='#c6a26455';ctx.strokeRect(48,48,984,1254);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=cream;ctx.font='42px Georgia, serif';ctx.fillText('LegacyChain',540,114);
  ctx.strokeStyle=gold;ctx.beginPath();ctx.moveTo(455,167);ctx.lineTo(625,167);ctx.stroke();
  for(const radius of [202,224,249]){ctx.beginPath();ctx.strokeStyle='#c6a26433';ctx.arc(540,365,radius,0,Math.PI*2);ctx.stroke();}
  // Folded archival envelope, with a green wax seal.
  const x=340,y=252,w=400,h=248;ctx.fillStyle='#b98b51';ctx.fillRect(x,y,w,h);
  const poly=(points:number[][],fill:string)=>{ctx.fillStyle=fill;ctx.beginPath();points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fill()};
  poly([[x,y],[x+w*.55,y+h*.51],[x,y+h]],'#dabc85');poly([[x+w,y],[x+w*.45,y+h*.51],[x+w,y+h]],'#cea971');
  poly([[x,y+h],[x+w/2,y+h*.39],[x+w,y+h]],'#e5c594');poly([[x,y],[x+w/2,y+h*.69],[x+w,y]],'#f0d2a0');
  ctx.fillStyle='#286c51';ctx.strokeStyle='#9cb68b';ctx.lineWidth=5;ctx.beginPath();ctx.arc(540,410,49,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.strokeStyle=cream;ctx.lineWidth=6;ctx.beginPath();ctx.roundRect(524,404,32,25,4);ctx.stroke();ctx.beginPath();ctx.arc(540,404,11,Math.PI,0);ctx.stroke();
  ctx.fillStyle=gold;ctx.font='bold 188px Georgia,serif';ctx.fillText(String(year),540,703);
  function fitLine(text:string,y:number,initial:number,maxWidth:number,color:string) {
    let size=initial;ctx.fillStyle=color;
    do{ctx.font=size+'px Georgia, "Times New Roman", serif';size-=2;}while(ctx.measureText(text).width>maxWidth&&size>16);
    ctx.fillText(text,540,y,maxWidth);
  }
  fitLine(t('challengeCardSealed',lang),841,56,920,cream);
  fitLine(t('challengeCardPrompt',lang),914,38,920,cream);
  ctx.strokeStyle='#a17f48';ctx.beginPath();ctx.moveTo(118,987);ctx.lineTo(962,987);ctx.stroke();
  const img=new Image();img.src=qr;await img.decode();
  ctx.fillStyle='#fff';ctx.fillRect(448,1026,184,184);ctx.imageSmoothingEnabled=false;ctx.drawImage(img,454,1032,172,172);
  ctx.fillStyle=gold;ctx.font='30px Arial,sans-serif';ctx.fillText('thechainlegacy.com',540,1253);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image unavailable')),'image/png'));
}
export function CapsuleShareCard({lang,year,onClose}: {lang:LangCode;year:number;onClose:()=>void}) {
  const [card,setCard]=useState<{blob:Blob;url:string}|null>(null);
  const [notice,setNotice]=useState('');const link=useRef<HTMLInputElement>(null);
  const section=useRef<HTMLElement>(null);
  useEffect(()=>{section.current?.scrollIntoView({block:'nearest'});},[]);
  useEffect(()=>{
    let active=true;let url:string|undefined;
    setCard(null);setNotice('');
    void makeCard(lang,year).then(blob=>{if(active){url=URL.createObjectURL(blob);setCard({blob,url})}}).catch(()=>{if(active)setNotice(t('shareAppShareError',lang))});
    return()=>{active=false;if(url)URL.revokeObjectURL(url)};
  },[lang,year]);
  const url=year===CHALLENGE_YEAR?CHALLENGE_URL:'https://thechainlegacy.com/';
  const file=card?new File([card.blob],'LegacyChain-'+year+'.png',{type:'image/png'}):null;
  const canShare=Boolean(file&&typeof navigator.share==='function'&&navigator.canShare?.({files:[file]}));
  async function copy(){try{await navigator.clipboard.writeText(url);setNotice(t('linkCopied',lang))}catch{link.current?.focus();link.current?.select();setNotice(t('shareAppCopyError',lang))}}
  async function share(){if(!file)return;try{await navigator.share({files:[file],url,title:'LegacyChain'})}catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))setNotice(t('shareAppShareError',lang))}}
  return <section ref={section} className="capsule-share-receipt" aria-label={t('challengeCardTitle',lang)}>
    <header><h3>{t('challengeCardTitle',lang)}</h3><button type="button" aria-label={t('close',lang)} onClick={onClose}><X size={22}/></button></header>
    <p>{t('challengeCardPrivacy',lang)}</p>
    {card&&<img className="capsule-share-image" src={card.url} width={1080} height={1350} alt={t('challengeCardSealed',lang)+' '+year}/>}
    <div className="capsule-share-actions">
      {card&&<a href={card.url} download={'LegacyChain-'+year+'.png'}><Download size={17}/>{t('challengeCardDownload',lang)}</a>}
      <button type="button" onClick={()=>void copy()}><Copy size={17}/>{t('shareAppCopy',lang)}</button>
      {canShare&&<button type="button" onClick={()=>void share()}><Share2 size={17}/>{t('shareAppSend',lang)}</button>}
    </div>
    <input ref={link} readOnly value={url} dir="ltr" aria-label={t('shareAppUrl',lang)} className="capsule-share-url" onFocus={event=>event.target.select()}/>
    <p role="status">{notice}</p>
  </section>;
}
