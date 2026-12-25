import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, CircleHelp, Fingerprint, GitBranch, HeartHandshake, LockKeyhole, Network, Plus, RefreshCw, ShieldCheck, UsersRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import {getCountryOptions} from '@/lib/countries';
import { prepareConnectPhoto } from '@/lib/connectPhoto';
import { MATCH_PROVIDERS,parseReportedMatches,type ReportedMatch } from '@/lib/connectImport';

type Evidence = { provider: string; cm: number; segments: number|null; relationship: string };
type Post = { id:string; mine:boolean; kind:'ancestor'|'memory'|'photo'; body:string; createdAt:string };
type Bridge = { selfCountry?:string|null;peerCountry?:string|null;id:string; state:'invited'|'pending'|'connected'; isOwner:boolean; selfLabel:string; peerLabel:string|null; evidence:Evidence|null; posts:Post[] };

function PrivatePhoto({bridgeId,post,token,lang}:{bridgeId:string;post:Post;token:string;lang:Parameters<typeof t>[1]}){
  const [image,setImage]=useState('');const [loading,setLoading]=useState(false);const [error,setError]=useState(false);
  useEffect(()=>{setImage('');setError(false);},[bridgeId,post.id,token]);
  async function open(){
    setLoading(true);setError(false);
    try{
      const r=await fetch('/api/connect',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'getPhoto',id:bridgeId,postId:post.id}),cache:'no-store'});
      if(!r.ok)throw new Error('photo');
      const {photo}=await r.json();
      if(typeof photo!=='string'||!photo.startsWith('/9j/'))throw new Error('photo');
      setImage('data:image/jpeg;base64,'+photo);
    }catch{setImage('');setError(true);}finally{setLoading(false);}
  }
  return image?<img className="connect-photo" src={image} alt={post.body}/>:<><button className="btn-sec" type="button" disabled={loading} onClick={open}>{t('connectViewPhoto',lang)}</button>{error&&<p role="alert">{t('connectError',lang)}</p>}</>;
}

export default function ConnectPanel() {
  const {lang,session,setPage}=useStore();
  const tr=(key:string)=>t(key,lang);
  const token=session?.access_token;
  const latestRequest=useRef(0);
  const [imported,setImported]=useState<ReportedMatch[]>([]);
  const [importError,setImportError]=useState(false);
  const [bridges,setBridges]=useState<Bridge[]>([]);
  const [selected,setSelected]=useState('');
  const [sharedCountry,setSharedCountry]=useState('');
  const countries=getCountryOptions(lang);
  const [mode,setMode]=useState<'create'|'accept'|null>(null);
  const [label,setLabel]=useState('');
  const [provider,setProvider]=useState('AncestryDNA');
  const [cm,setCm]=useState('');
  const [segments,setSegments]=useState('');
  const [relationship,setRelationship]=useState('');
  const [code,setCode]=useState('');
  const [consent,setConsent]=useState(false);
  const [newCode,setNewCode]=useState<{id:string;token:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState(false);
  const [post,setPost]=useState('');
  const [draftBridge,setDraftBridge]=useState('');
  const [kind,setKind]=useState<'ancestor'|'memory'|'photo'>('ancestor');
  const [photo,setPhoto]=useState('');
  const photoRequest=useRef(0);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState(false);
  const [demoSelected,setDemoSelected]=useState(0);
  const fetchBridges=useCallback(async(signal?:AbortSignal)=>{
    if(!token)return;
    const request=++latestRequest.current;
    const response=await fetch('/api/connect',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal});
    if(!response.ok){if(request===latestRequest.current&&!signal?.aborted)setBridges([]);throw new Error('connect');}
    const result=await response.json();
    if(!Array.isArray(result.bridges)){if(request===latestRequest.current&&!signal?.aborted)setBridges([]);throw new Error('connect');}
    if(!signal?.aborted&&request===latestRequest.current){setBridges(result.bridges);setNewCode(saved=>saved&&result.bridges.some((b:Bridge)=>b.id===saved.id&&b.state==='invited')?saved:null);setErr(false);}
  },[token]);
  useEffect(()=>{
    if(!token)return;
    const controller=new AbortController();
    const reload=()=>fetchBridges(controller.signal).catch(()=>{if(!controller.signal.aborted){setBridges([]);setErr(true);}});
    void reload();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void reload();},30000);
    const offline=()=>{latestRequest.current++;setBridges([]);setErr(true);};
    window.addEventListener('focus',reload);window.addEventListener('offline',offline);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',reload);window.removeEventListener('offline',offline);};
  },[token,fetchBridges]);
  const current=bridges.find(x=>x.id===selected) ?? bridges[0];
  useEffect(()=>{setPost('');setPhoto('');setPhotoError(false);photoRequest.current++;setPhotoBusy(false);setDraftBridge(current?.id??'');},[current?.id]);
  useEffect(()=>setSharedCountry(current?.selfCountry??''),[current?.id,current?.selfCountry]);
  const connected=bridges.filter(x=>x.state==='connected');
  const pending=bridges.length-connected.length;
  const start=(next:'create'|'accept')=>{setImported([]);setImportError(false);setMode(next);setConsent(false);setLabel('');setCode('');setCm('');setSegments('');setRelationship('');setNewCode(null);setErr(false);};
  async function action(body:Record<string,unknown>){
    if(!token||busy)return false;
    setBusy(true);setErr(false);
    try{
      const response=await fetch('/api/connect',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
      if(!response.ok)throw new Error('connect');
      const result=await response.json();
      if(typeof result.token==='string'&&typeof result.id==='string')setNewCode({id:result.id,token:result.token});
      if(typeof result.id==='string')setSelected(result.id);
      try{await fetchBridges();}catch{setErr(true);}
      return true;
    }catch{setErr(true);return false;}finally{setBusy(false);}
  }
  const selectMatch=(match:ReportedMatch)=>{setProvider(match.provider);setCm(String(match.cm));setSegments(match.segments===null?'':String(match.segments));setRelationship(match.relationship);};
  const loadMatchFile=async(file:File)=>{setImported([]);setImportError(false);try{if(file.size>256*1024)throw new Error('invalid');const rows=parseReportedMatches(await file.text(),file.name.toLowerCase().endsWith('.json'));setImported(rows);selectMatch(rows[0]);}catch{setImportError(true);}};
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(!consent)return;
    const body=mode==='create'?{action:'create',label,provider,cm:Number(cm),segments:segments?Number(segments):null,relationship,consent}
      :{action:'accept',label,token:code.trim(),consent};
    if(await action(body)){setMode(null);setImported([]);setConsent(false);setCode('');setLabel('');setCm('');setSegments('');setRelationship('');}
  };
  const refresh=async()=>{setBusy(true);try{await fetchBridges();}catch{setBridges([]);setErr(true);}finally{setBusy(false);}};
  const demo=!token;
  const graphNodes=demo?[{id:'example-a',peerLabel:tr('connectExampleA')},{id:'example-b',peerLabel:tr('connectExampleB')}]:connected;
  const graphSelected=demo?graphNodes[demoSelected]?.id:current?.id;
  const selectGraph=(id:string)=>{if(demo)setDemoSelected(graphNodes.findIndex(x=>x.id===id));else{setSelected(id);setPost('');photoRequest.current++;setPhotoBusy(false);setPhoto('');setPhotoError(false);}};
  return <div className="connect-workspace">
    <section className="connect-dashboard">
      <div className="connect-panel">
        <div className="connect-section-head"><div><span className="connect-kicker"><Network size={14}/> {tr('connectNetwork')}</span><h3>{tr('connectFamilyBridges')}</h3></div><span className="connect-badge"><LockKeyhole size={13}/>{demo?tr('connectDemo'):tr('connectPrivate')}</span></div>
        <div className="connect-graph">
          <div className="connect-graph-core"><UsersRound size={25}/><strong>{current?.selfLabel || tr('connectYourFamily')}</strong><small>{tr('connectPrivate')}</small></div>
          <div className="connect-graph-links">{graphNodes.length?graphNodes.map((node,i)=><button type="button" key={node.id} aria-pressed={graphSelected===node.id} className="connect-node" onClick={()=>selectGraph(node.id)} style={{'--node-order':i} as React.CSSProperties}><GitBranch size={19}/><span>{node.peerLabel}</span><ArrowRight size={15}/></button>):<div className="connect-empty-graph"><GitBranch size={23}/>{tr('connectEmpty')}</div>}</div>
        </div>
        {demo?<p className="connect-muted">{tr('connectDemoHint')}</p>:<div className="connect-stats"><div><strong>{connected.length}</strong><span>{tr('connectConnected')}</span></div><div><strong>{pending}</strong><span>{tr('connectPending')}</span></div></div>}
      </div>
      <div className="connect-panel connect-insight">
        <div className="connect-section-head"><span className="connect-kicker"><ShieldCheck size={15}/> {tr('connectPrivate')}</span><Fingerprint size={26}/></div>
        <h3>{tr('connectEvidence')}</h3><p>{tr('connectNoInference')}</p>
        <ol className="connect-steps"><li><span>01</span>{tr('connectImport')}</li><li><span>02</span>{tr('connectInvite')}</li><li><span>03</span>{tr('connectConfirm')}</li></ol>
        {demo?<button className="btn-primary" onClick={()=>setPage('landing')}>{tr('connectSignIn')}</button>:<div className="connect-actions"><button type="button" className="btn-primary" onClick={()=>start('create')}><Plus size={17}/>{tr('connectImport')}</button><button type="button" className="btn-sec" onClick={()=>start('accept')}>{tr('connectJoin')}</button></div>}
      </div>
    </section>
    {demo?<section className="connect-panel connect-sample-detail"><span className="connect-kicker"><CircleHelp size={15}/> {tr('connectDemo')}</span><h3>{graphNodes[demoSelected]?.peerLabel}</h3><p>{tr('connectDemoHint')}</p><div className="connect-sample-bridge"><GitBranch size={22}/><span>{tr('connectAncestor')}</span><HeartHandshake size={22}/><span>{tr('connectMemories')}</span></div></section>:<>
      {err&&<div role="alert" className="connect-geography-note">{tr('connectError')} <button type="button" className="btn-sec" disabled={busy} onClick={refresh}>{tr('refreshApp')}</button></div>}
      {newCode&&<section className="connect-panel"><h3>{tr('connectCode')}</h3><p>{tr('connectCodeHint')}</p><div className="connect-code"><code>{newCode.token}</code><button type="button" className="btn-sec" onClick={()=>navigator.clipboard.writeText(newCode.token).catch(()=>setErr(true))}>{tr('copy')}</button></div><button className="btn-sec" onClick={()=>setNewCode(null)}>{tr('cancelEdit')}</button></section>}
      {mode&&<form className="connect-panel connect-form" onSubmit={submit}>
        <h3>{tr(mode==='create'?'connectImport':'connectJoin')}</h3>
        <label>{tr('connectLabel')}<input className="form-input" required maxLength={80} value={label} onChange={e=>setLabel(e.target.value)} placeholder={tr('connectYourFamily')}/></label>
        {mode==='create'?<><div className="connect-file"><label>{tr('connectFile')}<input type="file" accept=".csv,.json,text/csv,application/json" onChange={e=>{const file=e.target.files?.[0];if(file)void loadMatchFile(file);e.target.value='';}}/></label><a className="connect-template" href={'data:text/csv;charset=utf-8,'+encodeURIComponent('provider,cm,segments,relationship\nAncestryDNA,173.45,8,Example only')} download="legacychain-match-template.csv">{tr('connectTemplate')}</a><p>{tr('connectFileHint')}</p>{importError&&<p role="alert">{tr('connectFileError')}</p>}{imported.length>1&&<label>{tr('dnaMatchesTitle')}<select className="form-select" onChange={e=>selectMatch(imported[Number(e.target.value)])}>{imported.map((m,i)=><option key={i} value={i}>{m.provider} · {m.cm} cM · {m.relationship}</option>)}</select></label>}</div><label>{tr('connectProvider')}<select className="form-select" value={provider} onChange={e=>setProvider(e.target.value)}>{MATCH_PROVIDERS.map(p=><option key={p} value={p}>{p==='Other'?tr('connectOther'):p}</option>)}</select></label><div className="connect-field-row"><label>{tr('dnaSharedCm')}<input className="form-input" required type="number" min=".01" max="7500" step=".01" value={cm} onChange={e=>setCm(e.target.value)}/></label><label>{tr('connectSegments')}<input className="form-input" type="number" min="1" max="1000" step="1" value={segments} onChange={e=>setSegments(e.target.value)}/></label></div><label>{tr('dnaRelationshipHint')}<input className="form-input" required maxLength={100} value={relationship} onChange={e=>setRelationship(e.target.value)}/></label></>:<label>{tr('connectCode')}<input className="form-input" required minLength={43} maxLength={43} autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} /></label>}
        <label className="connect-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>{tr('connectConsent')}</span></label>
        <div className="connect-actions"><button className="btn-primary" type="submit" disabled={!consent||busy}>{tr(mode==='create'?'connectInvite':'connectJoin')}</button><button className="btn-sec" type="button" onClick={()=>setMode(null)}>{tr('cancelEdit')}</button></div>
      </form>}
      <section className="connect-panel">
        <div className="connect-section-head"><h3>{tr('connectFamilyBridges')}</h3><button type="button" className="btn-sec" disabled={busy} onClick={refresh} aria-label={tr('refreshApp')}><RefreshCw size={17}/></button></div>
        {bridges.length===0?<p>{tr('connectEmpty')}</p>:<div className="connect-library">
          <div className="connect-list">{bridges.map(bridge=><button className="connect-list-item" type="button" aria-pressed={current?.id===bridge.id} key={bridge.id} onClick={()=>{setSelected(bridge.id);setPost('');photoRequest.current++;setPhotoBusy(false);setPhoto('');setPhotoError(false);}}><span>{bridge.peerLabel||tr('connectInvite')}</span><small>{tr(bridge.state==='connected'?'connectConnected':'connectPending')}</small></button>)}</div>
          {current&&<article className="connect-detail">
            <span className="connect-kicker"><CheckCircle2 size={15}/>{tr(current.state==='connected'?'connectConnected':'connectPending')}</span>
            {current.evidence&&<div className="connect-evidence"><strong>{new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(current.evidence.cm)} cM</strong><p>{current.evidence.provider==='Other'?tr('connectOther'):current.evidence.provider} · {current.evidence.relationship}{current.evidence.segments!==null?' · '+current.evidence.segments+' '+tr('connectSegmentCount'):''}</p><small>{tr('connectReported')}</small></div>}
            {current.state==='pending'&&current.isOwner&&<><p>{tr('connectVerifyPeer')} {current.peerLabel}</p><button type="button" className="btn-primary" disabled={busy} onClick={()=>{if(window.confirm(tr('connectVerifyPeer')+' '+current.peerLabel))void action({action:'confirm',id:current.id,consent:true});}}>{tr('connectConfirm')}</button></>}
            {current.state!=='connected'&&(!current.isOwner||current.state==='invited')&&<p>{tr('connectAwaiting')}</p>}
            {current.state==='connected'&&<><div className="connect-file"><label>{tr('atlasShareCountry')}<select aria-label={tr('atlasShareCountry')} className="form-select" value={sharedCountry} onChange={e=>setSharedCountry(e.target.value)}><option value="">{tr('atlasUnshare')}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label><p>{tr('atlasShareHint')}</p><button type="button" className="btn-sec" disabled={busy||sharedCountry===(current.selfCountry??'')} onClick={()=>void action({action:'shareCountry',id:current.id,country:sharedCountry||null,consent:true})}>{tr('atlasSaveCountry')}</button>{current.peerCountry&&<p>{tr('atlasPeerCountry')}: {countries.find(c=>c.code===current.peerCountry)?.name??current.peerCountry}</p>}</div>{current.posts.some(p=>p.kind==='ancestor')&&<div className="connect-ancestor-diagram"><div className="connect-kicker"><GitBranch size={16}/>{tr('connectAncestor')}</div><div className="connect-hypotheses">{current.posts.filter(p=>p.kind==='ancestor').map(p=><div key={p.id} className="connect-ancestor-node"><GitBranch size={17}/><span>{p.body}</span></div>)}</div><div className="connect-ancestor-branches"><div><UsersRound size={19}/>{current.selfLabel}</div><div><UsersRound size={19}/>{current.peerLabel}</div></div><small>{tr('connectAncestorHint')}</small></div>}<h4>{tr('connectMemories')}</h4><div className="connect-posts">{current.posts.map(p=><div key={p.id} className="connect-post"><span className="connect-kicker">{tr(p.kind==='ancestor'?'connectAncestor':p.kind==='photo'?'connectPhoto':'connectMemories')}</span><p>{p.body}</p>{p.kind==='photo'&&token&&<PrivatePhoto key={p.id} bridgeId={current.id} post={p} token={token} lang={lang}/ >}{p.mine&&<button type="button" className="btn-sec" onClick={()=>void action({action:'deletePost',id:current.id,postId:p.id})}>{tr('delete')}</button>}</div>)}</div>
            <form className="connect-form" onSubmit={async e=>{e.preventDefault();if(draftBridge!==current.id)return;if(await action({action:'post',id:current.id,kind,body:post,...(kind==='photo'?{photo}:{})})){setPost('');setPhoto('');}}}><select aria-label={tr('connectMemories')} className="form-select" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);photoRequest.current++;setPhotoBusy(false);setPhoto('');setPhotoError(false);}}><option value="ancestor">{tr('connectAncestor')}</option><option value="memory">{tr('connectMemories')}</option><option value="photo">{tr('connectPhoto')}</option></select>{kind==='photo'&&<div className="connect-file"><label>{tr('connectPhoto')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(file){const request=++photoRequest.current;setPhotoBusy(true);setPhoto('');setPhotoError(false);try{const data=await prepareConnectPhoto(file);if(photoRequest.current===request)setPhoto(data);}catch{if(photoRequest.current===request)setPhotoError(true);}finally{if(photoRequest.current===request)setPhotoBusy(false);}}}}/></label><p>{tr('connectPhotoHint')}</p>{photoError&&<p role="alert">{tr('connectPhotoError')}</p>}{photo&&<img className="connect-photo" src={'data:image/jpeg;base64,'+photo} alt={tr('connectPhoto')}/>}</div>}<textarea aria-label={tr(kind==='photo'?'connectPhotoCaption':'connectMemories')} className="form-input" required maxLength={1200} value={post} onChange={e=>setPost(e.target.value)} placeholder={tr(kind==='photo'?'connectPhotoCaption':'connectPostHint')}/><button type="submit" className="btn-primary" disabled={busy||draftBridge!==current.id||!post.trim()||(kind==='photo'&&(!photo||photoBusy))}>{tr('saveMessage')}</button></form></>}
            <div className="connect-actions connect-danger"><button type="button" className="btn-sec" disabled={busy} onClick={()=>{if(window.confirm(tr('connectRevokeConfirm')))void action({action:'revoke',id:current.id});}}>{tr('connectRevoke')}</button>{current.peerLabel&&<button type="button" className="btn-sec" disabled={busy} onClick={()=>{if(window.confirm(tr('connectRevokeConfirm')))void action({action:'block',id:current.id});}}>{tr('connectBlock')}</button>}</div>
          </article>}
        </div>}
      </section>
    </>}
  </div>;
}
