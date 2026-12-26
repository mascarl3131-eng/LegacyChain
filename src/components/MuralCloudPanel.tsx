import { useCallback, useEffect, useRef, useState } from 'react';
import { Cloud, RefreshCw, Upload, Download, RotateCcw, LockKeyhole } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';

type SharedMural = { png:string; revision:string; updatedAt:string };
type State = 'loading'|'ready'|'error'|'saving'|'conflict';
const endpoint = '/api/family-books?resource=mural';
const valid=(value:unknown):value is SharedMural=>{
  if (!value || typeof value!=='object') return false;
  const v=value as SharedMural;
  return typeof v.png==='string'&&v.png.startsWith('data:image/png;base64,iVBORw0KGgo')&&v.png.length<=2800000
    &&typeof v.revision==='string'&&/^[0-9a-f-]{36}$/i.test(v.revision)&&typeof v.updatedAt==='string'&&Number.isFinite(Date.parse(v.updatedAt));
};
export default function MuralCloudPanel({snapshot,importImage,restoreLocal,hasRecovery}:{
  snapshot:()=>string|null;
  importImage:(png:string)=>Promise<boolean>;
  restoreLocal:()=>Promise<boolean>;
  hasRecovery:boolean;
}) {
  const {session,activeFamilyId,familyVerified,lang}=useStore();
  const token=session?.access_token;
  const scope=JSON.stringify([session?.user.id,activeFamilyId,token,familyVerified]);
  const eligible=!!(token&&activeFamilyId&&familyVerified);
  const [state,setState]=useState<State>('loading');
  const [shared,setShared]=useState<SharedMural|null>(null);
  const [loadedScope,setLoadedScope]=useState('');
  const [importing,setImporting]=useState(false);
  const [localError,setLocalError]=useState(false);
  const generation=useRef(0);
  const request=useRef<AbortController|null>(null);
  const current=useRef(scope);
  current.current=scope;

  const refresh=useCallback(async (conflict=false)=>{
    if(!eligible||!activeFamilyId||!token) return;
    const version=++generation.current;
    request.current?.abort();
    const abort=new AbortController();request.current=abort;
    setState('loading');
    try {
      const response=await fetch(endpoint+'&familyId='+encodeURIComponent(activeFamilyId),{
        headers:{Authorization:'Bearer '+token},cache:'no-store',signal:abort.signal,redirect:'error'
      });
      const data=await response.json();
      if(!response.ok||!(data.mural===null||valid(data.mural)))throw new Error();
      if(generation.current!==version||current.current!==scope)return;
      setShared(data.mural);setLoadedScope(scope);setState(conflict?'conflict':'ready');
    }catch{
      if(generation.current===version&&current.current===scope){setShared(null);setLoadedScope('');setState('error');}
    }
  },[eligible,activeFamilyId,token,scope]);

  useEffect(()=>{
    setShared(null);setLoadedScope('');setState('loading');
    if(eligible)void refresh();
    return()=>{generation.current++;request.current?.abort();};
  },[eligible,refresh]);

  if(!session || !activeFamilyId)return null;
  const visible=eligible&&loadedScope===scope;
  const canPublish=visible&&(state==='ready'||state==='conflict')&&!importing;
  const mural=visible?shared:null;

  async function publish(){
    if(!canPublish||!token||!activeFamilyId)return;
    const png=snapshot();
    if(!png||png.length>2800000){setLocalError(true);return;}
    if(!window.confirm(t(mural?'muralCloudReplaceConfirm':'muralCloudShareConfirm',lang)))return;
    const version=++generation.current;
    request.current?.abort();const abort=new AbortController();request.current=abort;
    setState('saving');setLocalError(false);
    try {
      const response=await fetch(endpoint,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({familyId:activeFamilyId,png,expectedRevision:mural?.revision??null}),signal:abort.signal,redirect:'error'});
      if(generation.current!==version||current.current!==scope)return;
      if(response.status===409){await refresh(true);return;}
      const data=await response.json();
      if(!response.ok||!valid(data.mural))throw new Error();
      if(generation.current!==version||current.current!==scope)return;
      setShared(data.mural);setLoadedScope(scope);setState('ready');
    }catch{if(generation.current===version&&current.current===scope){setState('error');setLoadedScope('');}}
  }

  async function copy(){
    if(!mural||!canPublish||!window.confirm(t('muralCloudImportConfirm',lang)))return;
    setImporting(true);setLocalError(false);
    try{if(!await importImage(mural.png))setLocalError(true);}catch{setLocalError(true);}
    finally{setImporting(false);}
  }
  async function restore(){
    if(importing||!window.confirm(t('muralCloudImportConfirm',lang)))return;
    setImporting(true);setLocalError(false);
    try{if(!await restoreLocal())setLocalError(true);}catch{setLocalError(true);}
    finally{setImporting(false);}
  }

  return <section className="glass-card mural-cloud" aria-label={t('muralCloudTitle',lang)}>
    <div className="mural-cloud-head">
      <div><h3><Cloud size={18} aria-hidden="true"/> {t('muralCloudTitle',lang)}</h3><p>{t('muralCloudPrivate',lang)}</p></div>
      <button className="btn-sec" type="button" disabled={!eligible||state==='loading'||state==='saving'||importing} onClick={()=>void refresh()}><RefreshCw size={16} aria-hidden="true"/> {t('muralCloudRefresh',lang)}</button>
    </div>
    {!eligible?<p className="mural-cloud-status" role="status"><LockKeyhole size={15} aria-hidden="true"/> {t('muralCloudUnavailable',lang)}</p>:
      <p className="mural-cloud-status" role="status">{t(state==='loading'?'muralCloudLoading':state==='saving'?'muralCloudSaving':state==='error'?'muralCloudUnavailable':state==='conflict'?'muralCloudConflict':mural?'muralCloudPublished':'muralCloudEmpty',lang)}
        {visible&&mural&&state==='ready'?' · '+new Date(mural.updatedAt).toLocaleString(lang):''}</p>}
    {mural&&<img className="mural-cloud-preview" src={mural.png} alt={t('muralCloudTitle',lang)}/>}
    {localError&&<p className="mural-cloud-status" role="alert">{t('muralCloudLocalError',lang)}</p>}
    <div className="mural-cloud-actions">
      <button className="btn-sec" type="button" disabled={!canPublish} onClick={()=>void publish()}><Upload size={16} aria-hidden="true"/> {t('muralCloudPublish',lang)}</button>
      {mural&&<button className="btn-sec" type="button" disabled={!canPublish} onClick={()=>void copy()}><Download size={16} aria-hidden="true"/> {t('muralCloudCopy',lang)}</button>}
      {hasRecovery&&<button className="btn-sec" type="button" disabled={importing} onClick={()=>void restore()}><RotateCcw size={16} aria-hidden="true"/> {t('muralCloudRestore',lang)}</button>}
    </div>
  </section>;
}
