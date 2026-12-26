import {useEffect,useMemo,useRef,useState} from 'react';
import {Mercator} from '@visx/geo';
import {geoCentroid,geoInterpolate} from 'd3-geo';
import {feature} from 'topojson-client';
import type {FeatureCollection,Geometry} from 'geojson';
import type {Topology,GeometryCollection} from 'topojson-specification';
import {t,type LangCode} from '@/lib/i18n';
import type {AtlasCountry} from '@/lib/atlas';
import {COORD_MAP} from '@/lib/geoData';
import worldAtlas from 'world-atlas/countries-110m.json';
type AtlasTopology=Topology<{countries:GeometryCollection}>;
type Route={from:string;to:string;start:number;end:number};
const nameAliases:Record<string,string>={'United States':'United States of America','Czechia':'Czechia','Eswatini':'eSwatini','Côte d’Ivoire':'Côte d\'Ivoire','Democratic Republic of the Congo':'Dem. Rep. Congo','Republic of the Congo':'Congo','Central African Republic':'Central African Rep.','Dominican Republic':'Dominican Rep.','Bosnia & Herzegovina':'Bosnia and Herz.','Solomon Islands':'Solomon Is.','South Sudan':'S. Sudan','Equatorial Guinea':'Eq. Guinea','North Macedonia':'Macedonia','Western Sahara':'W. Sahara','Falkland Islands':'Falkland Is.','United States Virgin Islands':'Virgin Is.','Taiwan':'Taiwan','Palestine':'Palestine'};
export default function DnaWorldMap({countries,selected,onSelect,routes,lang}:{countries:AtlasCountry[];selected:string|null;onSelect:(code:string)=>void;routes:Route[];lang:LangCode}){
  const container=useRef<HTMLDivElement>(null);const [width,setWidth]=useState(480);const [zoom,setZoom]=useState(1);const [pan,setPan]=useState<[number,number]>([0,0]);
  const pointer=useRef<{x:number;y:number;pan:[number,number]}|null>(null);
  useEffect(()=>{if(!container.current)return;const r=new ResizeObserver(([e])=>setWidth(Math.max(180,e.contentRect.width)));r.observe(container.current);return()=>r.disconnect();},[]);
  const shapes=useMemo(()=>{const atlas=worldAtlas as unknown as AtlasTopology;return (feature(atlas,atlas.objects.countries) as FeatureCollection<Geometry>).features;},[]);
  const byName=useMemo(()=>{const m=new Map<string,[number,number]>();for(const c of shapes){const name=c.properties?.name;if(typeof name==='string'){const [lon,lat]=geoCentroid(c);if(Number.isFinite(lon)&&Number.isFinite(lat))m.set(name,[lon,lat]);}}return m;},[shapes]);
  function coordinates(c:AtlasCountry):[number,number]|undefined{
    const legacy=c.canonicalName==='United States'?'USA':c.canonicalName;
    const known=COORD_MAP[legacy];if(known)return [known[1],known[0]];
    return byName.get(c.canonicalName)??byName.get(nameAliases[c.canonicalName]);
  }
  const points=countries.flatMap(c=>{const coords=coordinates(c);return coords?[{country:c,coords}]:[];});
  const pointMap=new Map(points.map(p=>[p.country.code,p.coords]));
  const height=Math.max(265,Math.min(440,width*.58));
  const number=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const reset=()=>{setZoom(1);setPan([0,0]);};
  return <><div ref={container} className="atlas-map" style={{height}}><svg width={width} height={height} role="group" aria-label={t('dnaMapTitle',lang)}
    onPointerDown={e=>{if(e.pointerType!=='mouse'||(e.target as SVGElement).closest('[data-atlas-marker]'))return;pointer.current={x:e.clientX,y:e.clientY,pan};e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerMove={e=>{if(pointer.current){const p=pointer.current;setPan([Math.max(-width,Math.min(width,p.pan[0]+e.clientX-p.x)),Math.max(-height,Math.min(height,p.pan[1]+e.clientY-p.y))]);}}}
    onPointerUp={()=>{pointer.current=null;}} onPointerCancel={()=>{pointer.current=null;}}>
    <Mercator data={shapes} scale={width/6.3*zoom} translate={[width/2+pan[0],height/1.72+pan[1]]}>{({features,projection})=><>
      <g>{features.map(({path},i)=><path key={i} d={path||''} fill="var(--atlas-land)" stroke="var(--atlas-border)" strokeWidth=".65"/>)}</g>
      {routes.map((route,i)=>{const from=pointMap.get(route.from),to=pointMap.get(route.to);if(!from||!to)return null;const interpolate=geoInterpolate(from,to);let path='',lastX:number|null=null;for(let j=0;j<=32;j++){const p=projection(interpolate(j/32));if(!p)continue;const [x,y]=p;path+=(lastX===null||Math.abs(x-lastX)>width/2?'M':'L')+x+','+y;lastX=x;}return <path key={i} data-atlas-route={route.from+'-'+route.to} d={path} fill="none" stroke="var(--atlas-route,#deb977)" strokeDasharray="5 6" strokeWidth="1.8" opacity=".9" aria-hidden="true"/>;})}
      {points.map(({country:c,coords})=>{const xy=projection(coords);if(!xy)return null;const [x,y]=xy;const active=selected===c.code;const color=c.origins.length?'var(--atlas-pin-dna,#8fdcca)':c.peers.length?'var(--atlas-pin-peer,#d6b780)':c.people.length?'var(--atlas-pin-person,#bfa8ee)':'var(--atlas-pin-record,#91c7ed)';const label=c.name+(c.origins.length===1?' · '+number.format(c.origins[0].p)+'%':'');return <g key={c.code} data-atlas-marker={c.code} role="button" tabIndex={0} aria-label={label} aria-pressed={active} onClick={()=>onSelect(c.code)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(c.code);}}} style={{cursor:'pointer'}}>
        <circle cx={x} cy={y} r={21} fill="transparent"/><circle cx={x} cy={y} r={active?17:12} fill={color} opacity=".14"/><circle cx={x} cy={y} r={active?8:5.5} fill={color} stroke={active?'var(--atlas-pin-active,#fff)':'var(--atlas-pin-stroke,#dce5e9)'} strokeWidth={active?1.8:.8}/><text x={x} y={y-13} textAnchor="middle" fill="var(--atlas-label,#f7f0df)" fontSize={active?12:10} fontWeight={700} style={{paintOrder:'stroke',stroke:'var(--atlas-label-outline,#081323)',strokeWidth:3}}>{label}</text>
      </g>;})}
    </>}</Mercator>
  </svg><div className="atlas-map-controls"><button type="button" className="btn-sec" aria-label={t('zoomIn',lang)} onClick={()=>setZoom(z=>Math.min(2.8,z+.25))}>+</button><button type="button" className="btn-sec" aria-label={t('zoomOut',lang)} onClick={()=>setZoom(z=>Math.max(.8,z-.25))}>−</button><button type="button" className="btn-sec" aria-label={Math.round(zoom*100)+'% '+t('treeReset',lang)} onClick={reset}>{Math.round(zoom*100)}%</button></div></div>
  {countries.some(c=>!pointMap.has(c.code))&&<p className="connect-muted">{t('connectUnmapped',lang)} {countries.filter(c=>!pointMap.has(c.code)).map(c=>c.name).join(' · ')}</p>}</>;
}
