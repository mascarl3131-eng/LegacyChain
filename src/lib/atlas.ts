import {getCountryOptions,ISO_CODES,type CountryOption} from './countries';
import type {LangCode} from './i18n';
import type {OriginRow,TreeNode,Message} from './data';

import type {AtlasEntry} from './atlasEntry';
export type {AtlasEntry} from './atlasEntry';
export type AtlasJourney={id:string;section:'cities'|'countries';title:string;country:string;from:string;to:string;note:string};
export type AtlasPeer={id:string;label:string;country:string};
export type AtlasCountry={code:string;name:string;canonicalName:string;flag:string;origins:OriginRow[];people:TreeNode[];journeys:AtlasJourney[];peers:AtlasPeer[];entries:AtlasEntry[]};
export type AtlasLayer='all'|'dna'|'people'|'journey'|'peers'|'entries';
const normalize=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().toLowerCase();
const validCode=(value:unknown):value is string=>typeof value==='string'&&ISO_CODES.includes(value);
const names=new Map<string,Set<string>>();
for(const language of ['en','fr','es','pt','de','it','ar','zh','ja','ko','ru','hi','sw','nl'] as LangCode[]){
  for(const country of getCountryOptions(language)){
    for(const label of [country.name,country.canonicalName]){
      const key=normalize(label);
      const codes=names.get(key)??new Set<string>();codes.add(country.code);names.set(key,codes);
    }
  }
}
const explicitAliases:Record<string,string>={'usa':'US','united states of america':'US','uk':'GB','great britain':'GB','viet nam':'VN','czech republic':'CZ','ivory coast':'CI','south korea':'KR','north korea':'KP','russia':'RU'};
/** A country field only. No name, ethnicity, city or free-text inference. */
export function countryCode(value:unknown):string|null{
  if(typeof value!=='string'||!value.trim())return null;
  if(validCode(value.trim().toUpperCase())&&value.trim().length===2)return value.trim().toUpperCase();
  const key=normalize(value);if(explicitAliases[key])return explicitAliases[key];
  const matches=names.get(key);return matches?.size===1?[...matches][0]:null;
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown,max=300)=>typeof v==='string'?v.trim().slice(0,max):'';
export function parseAtlasJourney(data:unknown):AtlasJourney[]{
  if(!obj(data))return [];
  const items=Array.isArray(data.items)?data.items:Array.isArray(data.cities)?data.cities:[];
  return items.flatMap((row,i)=>{
    if(!obj(row))return [];
    const legacy=!Array.isArray(data.items);
    const section=legacy?'cities':row.section;
    if(section!=='cities'&&section!=='countries')return [];
    const title=str(legacy?row.city:row.title,120);
    // City name itself is never geocoded; visited country title is explicitly a country.
    const country=countryCode(section==='countries'?row.title:legacy?row.country:row.place);
    if(!title||!country)return [];
    return [{id:str(row.id,80)||'journey-'+i,section,title,country,from:str(row.from,40),to:str(row.to,40),note:str(row.note,1000)}];
  });
}
export function parseAtlasTree(data:unknown):TreeNode[]{
  if(!obj(data)||!Array.isArray(data.nodes))return [];
  return data.nodes.filter((n):n is TreeNode=>obj(n)&&typeof n.id==='number'&&typeof n.n==='string'&&Number.isFinite(n.b)&&Number.isFinite(n.gen)).slice(0,500);
}
export function parseAtlasPeers(data:unknown):AtlasPeer[]{
  if(!obj(data)||!Array.isArray(data.bridges))return [];
  return data.bridges.flatMap(b=>obj(b)&&b.state==='connected'&&validCode(b.peerCountry)&&typeof b.id==='string'&&typeof b.peerLabel==='string'
    ?[{id:b.id,label:b.peerLabel,country:b.peerCountry}]:[]);
}
export function buildAtlas(lang:LangCode,origins:OriginRow[],people:TreeNode[],journeys:AtlasJourney[],peers:AtlasPeer[],entries:AtlasEntry[]){
  const opts=getCountryOptions(lang),lookup=new Map(opts.map(c=>[c.code,c])),countries=new Map<string,AtlasCountry>();
  const get=(code:string)=>{let found=countries.get(code);const opt=lookup.get(code);if(!opt)return undefined;if(!found){found={...opt,origins:[],people:[],journeys:[],peers:[],entries:[]};countries.set(code,found);}return found;};
  const unmatched:OriginRow[]=[];
  for(const o of origins){if(!o.c||!Number.isFinite(o.p)||o.p<=0)continue;const code=countryCode(o.c);if(code)get(code)?.origins.push(o);else unmatched.push(o);}
  for(const n of people){if(n.birthCountry&&validCode(n.birthCountry))get(n.birthCountry)?.people.push(n);}
  for(const j of journeys)get(j.country)?.journeys.push(j);
  for(const p of peers)get(p.country)?.peers.push(p);
  for(const e of entries)get(e.country)?.entries.push(e);
  return {countries:[...countries.values()].sort((a,b)=>a.name.localeCompare(b.name,lang)),unmatched};
}
export function matchesLayer(c:AtlasCountry,layer:AtlasLayer){return layer==='all'||(layer==='dna'?c.origins.length:layer==='people'?c.people.length:layer==='journey'?c.journeys.length:layer==='peers'?c.peers.length:c.entries.length)>0;}
export function atlasCountryName(c:CountryOption){return c.name;}
const year=(s:string)=>{if(/^[0-9]{4}$/.test(s)){const y=Number(s);return y>=1?y:null;} if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const date=new Date(s+'T00:00:00Z');if(Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===s)return Number(s.slice(0,4));}return null;};
export function journeyRoutes(journeys:AtlasJourney[],until=Infinity){
  // Only cities with unambiguous years, no overlaps or inferred travel path.
  const dated=journeys.flatMap(j=>{const from=year(j.from),to=j.to?year(j.to):from;return j.section==='cities'&&from!==null&&to!==null&&from<=to&&from<=until?[{...j,start:from,end:to}]:[];}).sort((a,b)=>a.start-b.start);
  return dated.flatMap((a,i)=>{const b=dated[i+1];return b&&a.end<b.start&&a.country!==b.country?[{from:a.country,to:b.country,start:a.end,end:b.start}]:[];});
}
export function eventYear(value:string){return year(value);}


export function availableAtlasMessages(messages:Message[],verified:boolean,year=new Date().getUTCFullYear()){return verified?messages.filter(m=>m.type==='standard'&&(m.lock===null||typeof m.lock==='number'&&m.lock<=year)&&typeof m.id==='string'&&m.id.length>0):[];}
