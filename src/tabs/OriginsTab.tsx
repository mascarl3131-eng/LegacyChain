import { useState } from 'react';
import { UsersRound, Dna, FileUp, Globe2, Trash2, Plus, ShieldCheck } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t,registerEnglishFeature } from '@/lib/i18n';
import englishConnect from '@/lib/connectEnglish.json';
import { CHART_COLORS, DNA_SERVICES } from '@/lib/geoData';
import DnaImportPanel from '@/components/DnaImportPanel';
import DnaWorldMap from '@/components/DnaWorldMap';
import DnaQuickGuide from '@/components/DnaQuickGuide';
import { getCountryOptions } from '@/lib/countries';
import ConnectPanel from '@/components/ConnectPanel';
import './origins-connect.css';
registerEnglishFeature(englishConnect);

export default function OriginsTab() {
  const {lang,premium,user,session,originRows,setOriginRows,pacte,setPacte,setUpgradeOpen,showNotif}=useStore();
  const [view,setView]=useState<'connect'|'origins'>('connect');
  const tr=(key:string)=>t(key,lang);
  const countryOptions=getCountryOptions(lang);
  const number=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const total=Math.round(originRows.reduce((s,r)=>s+r.p,0)*100)/100;
  const totalStatus=Math.abs(total-100)<=.5?'ok':total<100?'low':'over';
  const addRow=()=>setOriginRows([...originRows,{c:'',p:0}]);
  const updateRow=(i:number,field:'c'|'p',val:string)=>{
    const updated=[...originRows];
    updated[i]={...updated[i],[field]:field==='p'?Math.max(0,Math.min(100,Number(val)||0)):val};
    setOriginRows(updated);
  };
  const removeRow=(i:number)=>setOriginRows(originRows.filter((_,j)=>j!==i));
  const signPacte=()=>{if(!pacte){setPacte(true);showNotif(tr('guardianSuccess'),'#00FFD1');}};
  const header=<><div className="connect-hero"><div className="connect-emblem"><Dna size={32} aria-hidden="true"/></div><div><div className="connect-kicker">LEGACYCHAIN / CONNECT</div><h2>{tr('originsTitle')}</h2><p>{tr('connectIntro')}</p></div></div><div className="connect-switch" role="group" aria-label={tr('originsTitle')}><button type="button" aria-pressed={view==='connect'} onClick={()=>setView('connect')}><UsersRound size={18}/>{tr('connectNetwork')}</button><button type="button" aria-pressed={view==='origins'} onClick={()=>setView('origins')}><Globe2 size={18}/>{tr('dnaMapTitle')}</button></div></>;
  if(view==='connect')return <div>{header}<ConnectPanel key={session?.user.id??'guest'}/></div>;
  if(!premium)return <div>{header}<section className="glass-card feature-preview"><div className="feature-preview-mark"><Dna size={34} strokeWidth={1.55} aria-hidden="true"/></div><p>{tr('dnaPremiumDesc')}</p><div className="feature-preview-grid"><div><FileUp size={25} aria-hidden="true"/><strong>{tr('dnaAssistantTitle')}</strong><p>{tr('dnaAssistantDesc')}</p></div><div><Globe2 size={25} aria-hidden="true"/><strong>{tr('dnaMapTitle')}</strong><p>{tr('originsSub')}</p></div></div><button type="button" className="family-premium-action" onClick={()=>setUpgradeOpen(true)}>{tr('unlockBtn')}</button></section></div>;
  const example=!session&&originRows.length===3&&originRows[0]?.c==='France'&&originRows[0]?.p===40&&originRows[1]?.c==='Senegal'&&originRows[1]?.p===35&&originRows[2]?.c==='Vietnam'&&originRows[2]?.p===25;
  return <div>{header}<div className="connect-workspace">
    <section className="connect-panel origins-map-panel">
      <div className="connect-section-head"><div><span className="connect-kicker"><Globe2 size={16}/>{tr('dnaMapTitle')}</span><h3>{tr('originsSub')}</h3></div><span className="connect-badge">{tr(example?'connectDemo':'notCertified')}</span></div>
      <p>{tr('dnaMapHint')}</p>
      <DnaWorldMap origins={originRows} lang={lang}/>
      <div className="origins-legend">
        {originRows.filter(o=>o.p>0&&o.c).map((o,i)=><div key={i} className="origins-legend-item"><span className="origins-dot" style={{background:CHART_COLORS[i%CHART_COLORS.length]}}/><span>{countryOptions.find(c=>c.canonicalName===o.c)?.name??o.c}</span><strong>{number.format(o.p)}%</strong><div className="origins-track"><div style={{width:o.p+'%',background:CHART_COLORS[i%CHART_COLORS.length]}}/></div></div>)}
      </div>
      <div className="connect-geography-note"><ShieldCheck size={17}/><span>{tr('connectNoInference')}</span></div>
    </section>
    <section className="connect-panel">
      <div className="connect-section-head"><div><span className="connect-kicker"><Dna size={16}/>{tr('dnaWarnTitle')}</span><h3>{tr('dnaAssistantTitle')}</h3></div><span className="connect-badge">{tr('connectPrivate')}</span></div>
      <p>{tr('dnaWarnText')}</p>
      <DnaImportPanel lang={lang} onApply={rows=>{setOriginRows(rows);showNotif(tr('dnaResultsApplied'),'#00FFD1');}}/>
      <div className="origins-rows">{originRows.map((row,i)=><div className="origins-row" key={i}>
        <select aria-label={tr('countryPlaceholder')+' '+(i+1)} className="form-select" value={row.c} onChange={e=>updateRow(i,'c',e.target.value)}>
          <option value="">{tr('countryPlaceholder')}</option>
          {row.c&&!countryOptions.some(c=>c.canonicalName===row.c)&&<option value={row.c}>{row.c}</option>}
          {countryOptions.map(country=><option key={country.code} value={country.canonicalName}>{country.flag} {country.name}</option>)}
        </select>
        <input aria-label={tr('dnaSharedPercent')+' '+(i+1)} type="number" min="0" max="100" step="0.01" className="form-input" placeholder="%" value={row.p||''} onChange={e=>updateRow(i,'p',e.target.value)}/>
        <button type="button" className="btn-sec" aria-label={tr('delete')+' '+(i+1)} onClick={()=>removeRow(i)}><Trash2 size={17}/></button>
      </div>)}</div>
      <button type="button" className="btn-sec origins-add" onClick={addRow}><Plus size={17}/>{tr('addOrigin')}</button>
      <div className={'origins-total '+totalStatus} role="status">{totalStatus==='ok'?tr('totalOk'):totalStatus==='low'?tr('totalLow'):tr('totalOver')} · {number.format(total)}%</div>
      <DnaQuickGuide lang={lang}/>
    </section>
    <details className="connect-panel origins-resources"><summary>{tr('connectProvider')}</summary><div className="origins-provider-grid">{DNA_SERVICES.map(s=><a key={s.name} href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>)}</div><p>{tr('connectNoInference')}</p></details>
    <details className="connect-panel origins-resources"><summary>{tr('pacteTitle')}</summary><p>{tr('commitLegacy')} {tr('yourChildren')} {tr('age60')}.</p>{pacte&&user&&<p>{user.first} · {new Date().getFullYear()}</p>}<button type="button" className="btn-primary" disabled={pacte} onClick={signPacte}>{tr('signPacte')}</button></details>
  </div></div>;
}
