import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CloudUpload, Heart, ImagePlus, LockKeyhole, Palette, RefreshCw, Trash2, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t, type LangCode } from '@/lib/i18n';

type Artwork={id:string;title:string;authorName:string;createdAt:string;own:boolean;likes:number;liked:boolean};
type Scope={family:string;token:string};
const endpoint='/api/family-books?resource=artworks';
const max=1400000;
const isArtwork=(x:unknown):x is Artwork=>{
 if(!x||typeof x!=='object')return false;
 const a=x as Artwork;
 return typeof a.id==='string'&&/^[a-f0-9-]{36}$/i.test(a.id)&&typeof a.title==='string'&&typeof a.authorName==='string'&&
 typeof a.createdAt==='string'&&Number.isFinite(Date.parse(a.createdAt))&&typeof a.own==='boolean'&&typeof a.liked==='boolean'&&Number.isSafeInteger(a.likes)&&a.likes>=0;
};
const validPng=(x:unknown):x is string=>typeof x==='string'&&x.length<=max&&x.startsWith('data:image/png;base64,iVBORw0KGgo');
async function galleryRequest(scope:Scope,method:string,action:{artworkId?:string;page?:number;title?:string;png?:string;liked?:boolean}={},signal?:AbortSignal){
 const q=new URLSearchParams({familyId:scope.family});
 if(action.artworkId)q.set('artworkId',action.artworkId);
 if(action.page!==undefined)q.set('page',String(action.page));
 const response=await fetch(endpoint+(method==='GET'?'&'+q:''),{
   method,headers:{Authorization:'Bearer '+scope.token,...(method==='GET'?{}:{'Content-Type':'application/json'})},
   ...(method==='GET'?{}:{body:JSON.stringify({familyId:scope.family,...action})}),signal,cache:'no-store',redirect:'error'
 });
 const json=await response.json();
 if(!response.ok)throw new Error(json?.code==='limit'?'limit':response.status===403||response.status===401?'access':'gallery');
 return json;
}
export async function artworkPng(source:string|File):Promise<string>{
 if(typeof source!=='string'&&(!['image/png','image/jpeg','image/webp'].includes(source.type)||source.size>12*1024*1024))throw new Error('image');
 const url=typeof source==='string'?source:URL.createObjectURL(source);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40_000_000)throw new Error('image');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw new Error('image');
  let factor=Math.min(1,1400/image.naturalWidth,1400/image.naturalHeight);
  for(let i=0;i<9;i++){
   canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const png=canvas.toDataURL('image/png');if(validPng(png))return png;
   factor*=.78;
  }
  throw new Error('image');
 }finally{if(typeof source!=='string')URL.revokeObjectURL(url);}
}
function ArtworkCard({art,scope,lang,busy,onLike,onDelete}:{art:Artwork;scope:Scope;lang:LangCode;busy:boolean;onLike:()=>void;onDelete:()=>void}){
 const [png,setPng]=useState<string|null>(null);
 const [failed,setFailed]=useState(false);
 const [show,setShow]=useState(false);
 const ref=useRef<HTMLDivElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const target=ref.current,controller=new AbortController();let started=false;
  const load=()=>{
   if(started)return;started=true;
   void galleryRequest(scope,'GET',{artworkId:art.id},controller.signal).then(data=>{
     if(!controller.signal.aborted&&validPng(data.png))setPng(data.png);else if(!controller.signal.aborted)setFailed(true);
   }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  };
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer?.disconnect();load();}},{rootMargin:'180px'});
  if(target&&observer)observer.observe(target);else load();
  return()=>{observer?.disconnect();controller.abort();};
 },[scope.family,scope.token,art.id]);
 useEffect(()=>{if(show&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[show]);
 return <article className="artwork-card">
   <div className="artwork-image-slot" ref={ref}>
    {png?<button type="button" className="artwork-preview" aria-label={art.title} onClick={()=>setShow(true)}><img src={png} alt={art.title}/></button>
      :<span className="artwork-placeholder"><Palette size={28} aria-hidden="true"/>{t(failed?'muralGalleryError':'muralCloudLoading',lang)}</span>}
   </div>
   <div className="artwork-caption"><h3>{art.title}</h3><p>{art.authorName} · {new Date(art.createdAt).toLocaleDateString(lang)}</p>
    <div className="artwork-actions"><button type="button" className="artwork-like" aria-pressed={art.liked} disabled={busy} onClick={onLike} aria-label={t(art.liked?'muralUnlike':'muralLike',lang)}><Heart size={20} fill={art.liked?'currentColor':'none'} aria-hidden="true"/><span>{art.likes}</span></button>
     {art.own&&<button type="button" className="artwork-delete" disabled={busy} aria-label={t('delete',lang)} onClick={onDelete}><Trash2 size={17} aria-hidden="true"/></button>}
    </div>
   </div>
   {show&&png&&<dialog className="artwork-dialog" ref={dialog} aria-label={art.title} onCancel={e=>{e.preventDefault();setShow(false);}} onClick={e=>{if(e.target===e.currentTarget)setShow(false);}}>
    <button type="button" aria-label={t('close',lang)} onClick={()=>setShow(false)}><X size={22}/></button><img src={png} alt={art.title}/>
   </dialog>}
 </article>;
}
export default function FamilyArtworkGallery({snapshot}:{snapshot:()=>string|null}){
 const {session,activeFamilyId,familyVerified,premium,lang,setUpgradeOpen}=useStore();
 if(!session||!activeFamilyId||!familyVerified)return <section className="gallery-family-only"><LockKeyhole size={27} aria-hidden="true"/><h3>{t('muralGallery',lang)}</h3><p>{t('muralGalleryMembers',lang)}</p></section>;
 // An account, membership or token change unmounts every private image and aborts pending reads.
 return <AuthorizedGallery key={JSON.stringify([session.user.id,activeFamilyId,session.access_token])} scope={{family:activeFamilyId,token:session.access_token}} premium={premium} lang={lang} snapshot={snapshot} unlock={()=>setUpgradeOpen(true)}/>;
}
function AuthorizedGallery({scope,premium,lang,snapshot,unlock}:{scope:Scope;premium:boolean;lang:LangCode;snapshot:()=>string|null;unlock:()=>void}){
 const [artworks,setArtworks]=useState<Artwork[]>([]);
 const [loading,setLoading]=useState(true);
 const [more,setMore]=useState(false);
 const [page,setPage]=useState(0);
 const [issue,setIssue]=useState('');
 const [busy,setBusy]=useState('');
 const [draft,setDraft]=useState<string|null>(null);
 const [title,setTitle]=useState('');
 const [sourceBusy,setSourceBusy]=useState(false);
 const generation=useRef(0);
 const abort=useRef(new AbortController());
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;abort.current.abort();};},[]);
 async function load(next=0){
  const current=++generation.current;setLoading(true);setIssue('');
  try{
   const data=await galleryRequest(scope,'GET',{page:next},abort.current.signal);
   if(!Array.isArray(data.artworks)||!data.artworks.every(isArtwork)||typeof data.hasMore!=='boolean')throw new Error();
   if(mounted.current&&generation.current===current){
    setArtworks(prev=>next?Array.from(new Map([...prev,...data.artworks].map(a=>[a.id,a])).values()):data.artworks);
    setMore(data.hasMore);setPage(next);
   }
  }catch{if(mounted.current&&generation.current===current){setArtworks([]);setMore(false);setIssue('muralGalleryError');}}
  finally{if(mounted.current&&generation.current===current)setLoading(false);}
 }
 useEffect(()=>{abort.current=new AbortController();void load();return()=>{abort.current.abort();generation.current++;};},[scope.family,scope.token]);
 async function prepare(source:string|File|null){
  if(!source||sourceBusy||busy)return;setSourceBusy(true);setIssue('');
  try{const png=await artworkPng(source);if(mounted.current)setDraft(png);}catch{if(mounted.current)setIssue('muralImageError');}
  finally{if(mounted.current)setSourceBusy(false);}
 }
 async function publish(e:FormEvent){
  e.preventDefault();if(!draft||!title.trim()||busy||!premium)return;setBusy('create');setIssue('');
  try{await galleryRequest(scope,'POST',{title:title.trim(),png:draft},abort.current.signal);if(mounted.current){setDraft(null);setTitle('');await load();}}
  catch(e){if(mounted.current){if(e instanceof Error&&e.message==='access')setArtworks([]);setIssue(e instanceof Error&&e.message==='limit'?'muralGalleryLimit':'muralGalleryError');}}
  finally{if(mounted.current)setBusy('');}
 }
 async function like(art:Artwork){
  if(busy)return;setBusy(art.id);setIssue('');
  try{const data=await galleryRequest(scope,'PUT',{artworkId:art.id,liked:!art.liked},abort.current.signal);
   if(typeof data.liked!=='boolean'||!Number.isSafeInteger(data.likes))throw new Error();
   if(mounted.current)setArtworks(prev=>prev.map(a=>a.id===art.id?{...a,liked:data.liked,likes:data.likes}:a));
  }catch(e){if(mounted.current){if(e instanceof Error&&e.message==='access')setArtworks([]);setIssue('muralGalleryError');}}finally{if(mounted.current)setBusy('');}
 }
 async function remove(art:Artwork){
  if(busy||!art.own||!window.confirm(t('muralDeleteConfirm',lang)))return;setBusy(art.id);
  try{await galleryRequest(scope,'DELETE',{artworkId:art.id},abort.current.signal);if(mounted.current)await load();}
  catch{if(mounted.current)setIssue('muralGalleryError');}finally{if(mounted.current)setBusy('');}
 }
 return <section className="family-artwork-gallery">
  <header className="gallery-heading"><div><span className="gallery-private"><LockKeyhole size={15}/>{t('muralGalleryPrivate',lang)}</span><h2>{t('muralGallery',lang)}</h2><p>{t('muralGalleryDesc',lang)}</p></div>
   <button type="button" className="mural-studio-button" disabled={loading||!!busy} onClick={()=>void load()} aria-label={t('muralCloudRefresh',lang)}><RefreshCw size={19}/></button></header>
  {premium?<div className="gallery-upload-actions">
    <label className="mural-studio-button gallery-upload"><ImagePlus size={19}/>{t('muralUpload',lang)}<input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('muralUpload',lang)} disabled={sourceBusy||!!busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void prepare(file);}}/></label>
    <button type="button" className="mural-studio-button" disabled={sourceBusy||!!busy} onClick={()=>void prepare(snapshot())}><CloudUpload size={19}/>{t('muralShareCanvas',lang)}</button>
   </div>:<button type="button" className="mural-studio-button" onClick={unlock}><LockKeyhole size={18}/>{t('muralGalleryPremium',lang)}</button>}
  {draft&&<form className="artwork-publish-form" onSubmit={publish}><img src={draft} alt=""/><label>{t('muralArtworkTitle',lang)}<input value={title} maxLength={100} required onChange={e=>setTitle(e.target.value)}/></label><p>{t('muralGalleryPrivate',lang)}</p><div className="gallery-upload-actions"><button type="submit" disabled={!title.trim()||!!busy} className="mural-studio-button is-primary"><CloudUpload size={18}/>{t('muralPublishArtwork',lang)}</button><button type="button" className="mural-studio-button" disabled={!!busy} onClick={()=>{setDraft(null);setTitle('');}}>{t('close',lang)}</button></div></form>}
  {issue&&<p role="alert" className="gallery-error">{t(issue,lang)}</p>}
  {!loading&&!artworks.length&&!issue&&<div className="gallery-empty"><Palette size={30} aria-hidden="true"/><p>{t('muralGalleryEmpty',lang)}</p></div>}
  <div className="artwork-grid">{artworks.map(art=><ArtworkCard key={art.id} art={art} scope={scope} lang={lang} busy={!!busy} onLike={()=>void like(art)} onDelete={()=>void remove(art)}/>)}</div>
  {loading&&<p role="status">{t('muralCloudLoading',lang)}</p>}
  {more&&<button type="button" className="mural-studio-button" disabled={loading} onClick={()=>void load(page+1)}>{t('muralLoadMore',lang)}</button>}
 </section>;
}
