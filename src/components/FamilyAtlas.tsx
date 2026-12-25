import {useEffect,useMemo,useRef,useState} from 'react';
import {BookOpen,Compass,Dna,GitBranch,Globe2,LockKeyhole,MapPin,Plus,Route,Search,ShieldCheck,UsersRound,X} from 'lucide-react';
import {useStore} from '@/lib/store';
import {t} from '@/lib/i18n';
import {getCountryOptions} from '@/lib/countries';
import {draftStorage,draftStatus,flushDrafts,guestJourneyKey} from '@/lib/vault';
import {useOnline} from '@/lib/connectivity';
import {useFamilyDraft} from '@/lib/familySync';
import {prepareConnectPhoto} from '@/lib/connectPhoto';
import {buildAtlas,matchesLayer,parseAtlasJourney,parseAtlasTree,parseAtlasPeers,journeyRoutes,eventYear,availableAtlasMessages,type AtlasJourney,type AtlasLayer,type AtlasPeer,type AtlasEntry} from '@/lib/atlas';
import {validAtlasEntries} from '@/lib/atlasEntry';
import type {OriginRow,TreeNode} from '@/lib/data';
import DnaWorldMap from './DnaWorldMap';

const layerConfig=[['all','atlasAll',Globe2],['dna','atlasDNA',Dna],['people','atlasPeople',GitBranch],['journey','atlasJourney',MapPin],['peers','atlasPeers',UsersRound],['entries','atlasArchive',BookOpen]] as const;
const examplePeople:TreeNode[]=[{id:1,n:'Robert Doe',b:1952,x:0,y:0,gen:0,birthCountry:'FR'},{id:2,n:'Irène Doe',b:1955,x:0,y:0,gen:0,birthCountry:'SN'}];
const exampleJourney:AtlasJourney[]=[{id:'demo-1',section:'cities',title:'Dakar',country:'SN',from:'1970',to:'1975',note:''},{id:'demo-2',section:'cities',title:'Paris',country:'FR',from:'1980',to:'1990',note:''}];

function readEntries(key:string):AtlasEntry[]{
  if(draftStatus(key)!=='ready')throw new Error('storage');
  const raw=draftStorage.getItem(key);if(raw===null)return [];
  const data=JSON.parse(raw);if(!validAtlasEntries(data))throw new Error('storage');return data;
}
export default function FamilyAtlas({origins,example,onNetwork}:{origins:OriginRow[];example:boolean;onNetwork:()=>void}){
  const {lang,session,activeFamilyId,familyVerified,familyName,setTab,showNotif,msgs,setImmersiveMsg}=useStore();
  const online=useOnline();
  const tr=(key:string)=>t(key,lang);
  const options=useMemo(()=>getCountryOptions(lang),[lang]);
  const format=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const [tree,setTree]=useState<TreeNode[]>([]);
  const [journey,setJourney]=useState<AtlasJourney[]>([]);
  const [peers,setPeers]=useState<AtlasPeer[]>([]);
  const [local,setLocal]=useState<AtlasEntry[]>([]);
  const [storageKey,setStorageKey]=useState<string|null>(null);
  const [storageError,setStorageError]=useState(false);
  const [remoteError,setRemoteError]=useState(false);
  const [layer,setLayer]=useState<AtlasLayer>('all');
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState<string|null>(null);
  const [detailTab,setDetailTab]=useState<Exclude<AtlasLayer,'all'>>('dna');
  const detailRef=useRef<HTMLElement>(null);
  const nextDetail=useRef<Exclude<AtlasLayer,'all'>|null>(null);
  const [routeMode,setRouteMode]=useState(false);
  const [until,setUntil]=useState<number>(new Date().getFullYear());
  const [editing,setEditing]=useState(false);
  const [kind,setKind]=useState<AtlasEntry['kind']>('memory');
  const [country,setCountry]=useState('');
  const [title,setTitle]=useState('');
  const [year,setYear]=useState('');
  const [note,setNote]=useState('');
  const [photo,setPhoto]=useState('');
  const [messageId,setMessageId]=useState('');
  const readable=availableAtlasMessages(msgs,!!session&&familyVerified&&online);
  const openedMemory=useRef<string|null>(null);
  useEffect(()=>{if(openedMemory.current&&!readable.some(m=>m.id===openedMemory.current)){openedMemory.current=null;setImmersiveMsg(null);}},[readable,setImmersiveMsg]);
  const [busy,setBusy]=useState(false);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [formError,setFormError]=useState(false);
  const photoRequest=useRef(0);
  const treeDraft=useFamilyDraft('tree'),journeyDraft=useFamilyDraft('journey');
  const token=session?.access_token;
  // The entire component is keyed by account + family. No data survives a family switch.
  useEffect(()=>{
    let cancelled=false;
    async function load(){
      try{
        if(session&&!activeFamilyId)return;
        const journeyKey=!session?await guestJourneyKey(familyName):null;
        const key=session?'legacychain-atlas-'+JSON.stringify([session.user.id,activeFamilyId]):journeyKey!.replace('legacychain-life-journey-','legacychain-atlas-');
        const entries=readEntries(key);
        if(cancelled)return;
        setStorageKey(key);setLocal(entries);setStorageError(false);
        if(!session){
          const savedTree=draftStorage.getItem('legacychain-guest-tree');
          const savedJourney=draftStorage.getItem(journeyKey!);
          setTree(savedTree?parseAtlasTree(JSON.parse(savedTree)):[]);
          setJourney(savedJourney?parseAtlasJourney(JSON.parse(savedJourney)):[]);
        }
      }catch{if(!cancelled)setStorageError(true);}
    }
    void load();return()=>{cancelled=true;};
  },[session?.user.id,activeFamilyId,familyName]); // session refresh does not reload private device notes
  useEffect(()=>{
    if(!token||!activeFamilyId||!familyVerified||!online){if(session){setTree([]);setJourney([]);}return;}
    const controller=new AbortController();let version=0;
    async function refresh(){
      const current=++version;
      const load=async(path:string)=>{const response=await fetch(path+'?familyId='+encodeURIComponent(activeFamilyId!),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('atlas');return response.json();};
      const results=await Promise.allSettled([load('/api/family-tree'),load('/api/family-journey')]);
      if(controller.signal.aborted||current!==version)return;
      setTree(results[0].status==='fulfilled'?parseAtlasTree(results[0].value):[]);
      setJourney(results[1].status==='fulfilled'?parseAtlasJourney(results[1].value):[]);
      setRemoteError(results.some(r=>r.status==='rejected'));
    }
    void refresh();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);
    window.addEventListener('focus',refresh);return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[token,activeFamilyId,familyVerified,online]);
  useEffect(()=>{
    if(!token||!online){setPeers([]);return;}
    const controller=new AbortController();let version=0;
    async function refresh(){
      const current=++version;
      try{const r=await fetch('/api/connect',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});if(!r.ok)throw new Error('atlas');const d=await r.json();if(!controller.signal.aborted&&current===version)setPeers(parseAtlasPeers(d));}
      catch{if(!controller.signal.aborted&&current===version)setPeers([]);}
    }
    void refresh();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);window.addEventListener('focus',refresh);return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[token,online]);
  // Use local unsaved drafts only for the currently verified family.
  const accessibleTree=session&&!familyVerified?[]:treeDraft.draft?parseAtlasTree(treeDraft.draft.payload):tree;
  const accessibleJourney=session&&!familyVerified?[]:journeyDraft.draft?parseAtlasJourney(journeyDraft.draft.payload):journey;
  const demo=example&&!session&&accessibleTree.length===0&&accessibleJourney.length===0&&local.length===0;
  const people=demo?examplePeople:accessibleTree;
  const trips=demo?exampleJourney:accessibleJourney;
  const sourcePeers=online?peers:[];
  const atlas=useMemo(()=>buildAtlas(lang,origins,people,trips,sourcePeers,local),[lang,origins,people,trips,sourcePeers,local]);
  const filtered=atlas.countries.filter(c=>matchesLayer(c,layer)&&(!query.trim()||c.name.toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang))||c.canonicalName.toLowerCase().includes(query.trim().toLowerCase())));
  const active=filtered.find(c=>c.code===selected)??filtered[0];
  const detailOptions=active?[['dna','atlasDNA',Dna,active.origins.length],['people','atlasPeople',GitBranch,active.people.length],['journey','atlasJourney',MapPin,active.journeys.length],['peers','atlasPeers',UsersRound,active.peers.length],['entries','atlasArchive',BookOpen,active.entries.length]] as const:[];
  useEffect(()=>{if(active){const first=detailOptions.find(x=>x[3]>0)?.[0]??'dna';setDetailTab(nextDetail.current??(layer==='all'?first:layer));nextDetail.current=null;}},[active?.code,layer]);
  useEffect(()=>{if(detailRef.current)detailRef.current.scrollTop=0;},[detailTab,active?.code]);
  const generationBase=people.length?Math.min(...people.map(n=>n.gen)):0;
  const years=trips.flatMap(j=>[eventYear(j.from),eventYear(j.to)]).filter((y):y is number=>y!==null);
  const minYear=years.length?Math.min(...years):1900,maxYear=years.length?Math.max(...years):new Date().getFullYear();
  const effectiveYear=Math.max(minYear,Math.min(maxYear,until));
  const routes=routeMode?journeyRoutes(trips,effectiveYear):[];
  const select=(code:string)=>{setSelected(code);};
  const newEntry=(code:string)=>{setCountry(code);setKind('memory');setTitle('');setYear('');setNote('');setPhoto('');setMessageId('');setFormError(false);photoRequest.current++;setPhotoBusy(false);setEditing(true);};
  const saveEntries=async(next:AtlasEntry[])=>{
    if(!storageKey||busy||!validAtlasEntries(next)){setFormError(true);return false;}
    setBusy(true);setFormError(false);
    try{
      // Never overwrite a newer draft edited in another tab.
      const current=readEntries(storageKey);
      if(JSON.stringify(current)!==JSON.stringify(local))throw new Error('conflict');
      draftStorage.setItem(storageKey,JSON.stringify(next));
      await flushDrafts(storageKey);
      setLocal(next);showNotif(tr('atlasSaved'),'#00FFD1');return true;
    }catch{setFormError(true);try{setLocal(readEntries(storageKey));}catch{setStorageError(true);}return false;}finally{setBusy(false);}
  };
  const submit=async(e:React.FormEvent)=>{e.preventDefault();const item:AtlasEntry={id:crypto.randomUUID(),country,kind,title:title.trim(),year,note:note.trim(),...(kind==='photo'?{photo}:{}),...(kind==='memory'&&readable.some(m=>m.id===messageId)?{messageId}:{})};if(await saveEntries([...local,item])){nextDetail.current='entries';setSelected(country);setLayer('all');setQuery('');setEditing(false);setPhoto('');setDetailTab('entries');}};
  return <section className="connect-panel atlas-panel">
    <div className="connect-section-head"><div><span className="connect-kicker"><Compass size={17}/> LEGACYCHAIN / ATLAS</span><h3>{tr('atlasTitle')}</h3><p>{tr('atlasSubtitle')}</p></div><span className="connect-badge"><LockKeyhole size={14}/>{tr(demo?'connectDemo':'connectPrivate')}</span></div>
    {demo&&<p className="atlas-demo">{tr('atlasDemo')}</p>}
    {remoteError&&<p role="status" className="connect-geography-note">{tr('atlasRemoteError')}</p>}
    <div className="atlas-controls"><div className="atlas-toolbar" role="group" aria-label={tr('atlasLayers')}>{layerConfig.map(([id,key,Icon])=><button type="button" key={id} className="btn-sec" aria-pressed={layer===id} onClick={()=>{setLayer(id);setSelected(null);}}><Icon size={15}/>{tr(key)}</button>)}</div>
    <div className="atlas-search"><Search size={17}/><input aria-label={tr('atlasSearch')} placeholder={tr('atlasSearch')} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className="btn-sec" aria-label={tr('clear')} onClick={()=>setQuery('')}><X size={17}/></button>}</div>
    </div><div className="atlas-layout"><div className="atlas-map-column">
      <DnaWorldMap countries={filtered} selected={active?.code??null} onSelect={select} routes={routes} lang={lang}/>
      <div className="atlas-route"><button className="btn-sec" type="button" aria-pressed={routeMode} onClick={()=>{setRouteMode(v=>!v);setLayer('all');setQuery('');}}><Route size={17}/>{tr('atlasRouteMode')}</button>{routeMode&&<><span className="connect-badge">{tr('atlasExperimental')}</span><label>{tr('atlasUntil')} <strong>{effectiveYear}</strong><input type="range" min={minYear} max={maxYear} value={effectiveYear} onChange={e=>setUntil(Number(e.target.value))}/></label><p>{tr('atlasRouteNote')}</p></>}</div>
      <div className="atlas-country-list">{filtered.map(c=><button type="button" key={c.code} className="atlas-country" aria-pressed={active?.code===c.code} onClick={()=>select(c.code)}><span>{c.flag} {c.name}</span><small>{c.origins.length===1?format.format(c.origins[0].p)+'%':(c.origins.length+c.people.length+c.journeys.length+c.peers.length+c.entries.length)+' · '+tr('atlasSources')}</small></button>)}</div>
      {atlas.unmatched.length>0&&<p className="connect-geography-note">{tr('connectUnmapped')} {atlas.unmatched.map(r=>r.c+' '+format.format(r.p)+'%').join(' · ')}</p>}
    </div><aside ref={detailRef} className="atlas-detail" aria-live="polite">
      {active?<><div className="atlas-detail-title"><span>{active.flag}</span><div><span className="connect-kicker">{tr('atlasCountryFile')}</span><h3>{active.name}</h3></div></div><div className="atlas-detail-tabs" role="group" aria-label={tr('atlasCountryFile')}>{detailOptions.map(([id,key,Icon,count])=><button key={id} className="btn-sec" type="button" aria-pressed={detailTab===id} onClick={()=>setDetailTab(id)}><Icon size={16}/><span>{tr(key)} <small>{count}</small></span></button>)}</div>
      {detailTab==='dna'&&<div className="atlas-detail-block"><h4><Dna size={17}/>{tr('atlasDNA')}</h4>{example&&<small>{tr('connectDemo')}</small>}{active.origins.map((o,i)=><div key={i} className="atlas-evidence"><span>{o.c}</span><strong>{format.format(o.p)}%</strong></div>)}<small>{tr('connectNoInference')}</small></div>}
      {detailTab==='people'&&<div className="atlas-detail-block"><h4><GitBranch size={17}/>{tr('atlasPeople')} ({active.people.length})</h4>{active.people.map(n=><div key={n.id} className="atlas-record"><strong>{n.n}</strong><small>{tr('birthYear')}: {n.b} · {tr('treeGeneration')} {n.gen-generationBase+1}</small></div>)}{!active.people.length&&<p>{tr('atlasNoPeople')}</p>}<button type="button" className="btn-sec" onClick={()=>setTab('tree')}>{tr('atlasOpenTree')}</button></div>}
      {detailTab==='journey'&&<div className="atlas-detail-block"><h4><MapPin size={17}/>{tr('atlasJourney')} ({active.journeys.length})</h4>{active.journeys.map(j=><div key={j.id} className="atlas-record"><strong>{j.title}</strong><small>{[j.from,j.to].filter(Boolean).join(' → ')||tr('atlasUnknown')}</small>{j.note&&<p>{j.note}</p>}</div>)}{!active.journeys.length&&<p>{tr('atlasNoJourney')}</p>}<button type="button" className="btn-sec" onClick={()=>setTab('journey')}>{tr('atlasOpenJourney')}</button></div>}
      {detailTab==='peers'&&<div className="atlas-detail-block"><h4><UsersRound size={17}/>{tr('atlasPeers')} ({active.peers.length})</h4>{active.peers.map(p=><div key={p.id} className="atlas-record"><strong>{p.label}</strong><small>{tr('atlasPeerCountry')}</small></div>)}{!active.peers.length&&<p>{tr('atlasNoPeers')}</p>}<button className="btn-sec" type="button" onClick={onNetwork}>{tr('connectNetwork')}</button></div>}
      {detailTab==='entries'&&<div className="atlas-detail-block"><h4><BookOpen size={17}/>{tr('atlasArchive')} ({active.entries.length})</h4>{active.entries.map(e=><div key={e.id} className="atlas-record"><small>{tr(e.kind==='photo'?'atlasPhoto':e.kind==='document'?'atlasDocument':'atlasMemory')} {e.year&&' · '+e.year}</small><strong>{e.title}</strong>{e.photo&&<img className="connect-photo" src={'data:image/jpeg;base64,'+e.photo} alt={e.title}/>}<p>{e.note}</p>{e.messageId&&(readable.some(m=>m.id===e.messageId)?<button className="btn-sec" type="button" onClick={()=>{const m=readable.find(m=>m.id===e.messageId);if(m){openedMemory.current=m.id;setImmersiveMsg(m);}}}>{tr('read')}</button>:<small>{tr('atlasRemoteError')}</small>)}<button className="btn-sec" type="button" disabled={busy} onClick={()=>{if(window.confirm(tr('atlasRemove')))void saveEntries(local.filter(x=>x.id!==e.id));}}>{tr('delete')}</button></div>)}{!active.entries.length&&<p>{tr('atlasNoEntries')}</p>}</div>}</>:<p>{tr('atlasEmpty')}</p>}
      <button type="button" className="btn-primary atlas-add" disabled={!storageKey||storageError||busy} onClick={()=>newEntry(active?.code??'')}><Plus size={18}/>{tr('atlasAdd')}</button>
      <small>{tr('atlasLocal')}</small>
    </aside></div>
    <div className="atlas-metrics"><div><strong>{atlas.countries.length}</strong><span>{tr('atlasCountries')}</span></div><div><strong>{atlas.countries.filter(c=>c.origins.length).length}</strong><span>{tr('atlasDNA')}{example?' · '+tr('connectDemo'):''}</span></div><div><strong>{trips.length}</strong><span>{tr('atlasJourney')}</span></div><div><strong>{sourcePeers.length}</strong><span>{tr('atlasPeers')}</span></div></div>
    {storageError&&<p role="alert">{tr('atlasStorageError')}</p>}
    {editing&&<form className="atlas-entry-form connect-form" onSubmit={submit}><div className="connect-section-head"><h3>{tr('atlasAdd')}</h3><button className="btn-sec" type="button" onClick={()=>{photoRequest.current++;setEditing(false);setPhoto('');}} aria-label={tr('close')}><X size={18}/></button></div>
      <label>{tr('countryPlaceholder')}<select aria-label={tr('countryPlaceholder')} className="form-select" required value={country} onChange={e=>setCountry(e.target.value)}><option value="">{tr('countryPlaceholder')}</option>{options.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <label>{tr('atlasArchive')}<select aria-label={tr('atlasArchive')} className="form-select" value={kind} onChange={e=>{setKind(e.target.value as AtlasEntry['kind']);setMessageId('');photoRequest.current++;setPhoto('');setPhotoBusy(false);}}><option value="memory">{tr('atlasMemory')}</option><option value="document">{tr('atlasDocument')}</option><option value="photo">{tr('atlasPhoto')}</option></select></label>
      {kind==='memory'&&readable.length>0&&<label>{tr('atlasLinkMemory')}<select className="form-select" aria-label={tr('atlasLinkMemory')} value={messageId} onChange={e=>setMessageId(e.target.value)}><option value="">{tr('atlasUnknown')}</option>{readable.map(m=><option key={m.id} value={m.id}>{m.a} · {m.y} · {m.text.slice(0,65)}</option>)}</select></label>}<label>{tr('atlasTitleField')}<input aria-label={tr('atlasTitleField')} className="form-input" required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>{tr('atlasYear')}<input aria-label={tr('atlasYear')} className="form-input" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={year} onChange={e=>setYear(e.target.value)}/></label>
      <label>{tr('atlasNote')}<textarea aria-label={tr('atlasNote')} className="form-input" maxLength={1500} value={note} onChange={e=>setNote(e.target.value)}/></label>
      {kind==='photo'&&<><label>{tr('atlasPhoto')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;const id=++photoRequest.current;setPhotoBusy(true);setFormError(false);setPhoto('');try{const data=await prepareConnectPhoto(file);if(id===photoRequest.current)setPhoto(data);}catch{if(id===photoRequest.current)setFormError(true);}finally{if(id===photoRequest.current)setPhotoBusy(false);}}}/></label>{photo&&<img className="connect-photo" src={'data:image/jpeg;base64,'+photo} alt={title||tr('atlasPhoto')}/>}<p>{tr('connectPhotoHint')}</p></>}
      <p>{tr('atlasLocal')}</p>{formError&&<p role="alert">{tr('atlasStorageError')}</p>}<button type="submit" className="btn-primary" disabled={busy||photoBusy||!country||!title.trim()||(kind==='photo'&&!photo)}>{tr('saveMessage')}</button>
    </form>}
    <div className="connect-geography-note"><ShieldCheck size={17}/><span>{tr('connectNoInference')}</span></div>
  </section>;
}
