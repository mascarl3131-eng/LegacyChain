import {ISO_CODES} from './countries';
export type AtlasEntry={id:string;country:string;kind:'memory'|'document'|'photo';title:string;year:string;note:string;photo?:string;messageId?:string};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validAtlasEntries(v:unknown):v is AtlasEntry[]{
  return Array.isArray(v)&&v.length<=100&&v.filter(x=>x?.kind==='photo').length<=12&&new Set(v.map(x=>x?.id)).size===v.length&&v.every(x=>obj(x)
    &&typeof x.id==='string'&&x.id.length<=80&&typeof x.country==='string'&&ISO_CODES.includes(x.country)&&['memory','document','photo'].includes(String(x.kind))
    &&typeof x.title==='string'&&!!x.title.trim()&&x.title.length<=120&&typeof x.year==='string'&&(!x.year||/^[0-9]{4}$/.test(x.year))
    &&typeof x.note==='string'&&x.note.length<=1500&&Object.keys(x).every(k=>['id','country','kind','title','year','note','photo','messageId'].includes(k))
    &&(x.messageId===undefined||(x.kind==='memory'&&typeof x.messageId==='string'&&x.messageId.length>0&&x.messageId.length<=100))
    &&(x.kind==='photo'?typeof x.photo==='string'&&x.photo.length<=350000&&/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(x.photo):x.photo===undefined));
}
