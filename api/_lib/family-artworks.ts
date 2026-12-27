import type { ApiRequest, ApiResponse } from './http.js';
import { getAdminSupabase, getAuthenticatedUser } from './server.js';
import { validMuralPng } from './family-mural.js';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=(x:unknown):x is string=>typeof x==='string'&&uuid.test(x);
export const artworkMax=1400000;
const validPng=(x:unknown):x is string=>validMuralPng(x)&&x.length<=artworkMax;
export default async function artworkHandler(req:ApiRequest,res:ApiResponse){
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','POST','PUT','DELETE'].includes(req.method||''))return res.status(405).json({error:'Method not allowed'});
  if(!req.headers.authorization?.startsWith('Bearer '))return res.status(401).json({error:'Authentication required'});
  const user=await getAuthenticatedUser(req);
  if(!user)return res.status(401).json({error:'Authentication required'});
  const q=new URL(req.url||'/','https://thechainlegacy.com').searchParams;
  const body=req.body||{};
  const method=req.method;
  const family=method==='GET'?q.get('familyId'):body.familyId;
  if(!validId(family))return res.status(400).json({error:'Invalid family'});
  const id=method==='GET'?q.get('artworkId'):body.artworkId;
  const action=method==='GET'?(id===null?'list':'get'):method==='POST'?'create':method==='PUT'?'like':'delete';
  if(['get','like','delete'].includes(action)&&!validId(id))return res.status(400).json({error:'Invalid artwork'});
  const page=action==='list'?Number(q.get('page')||0):0;
  if(action==='list'&&(!Number.isInteger(page)||page<0||page>10))return res.status(400).json({error:'Invalid page'});
  let title:string|null=null,png:string|null=null,liked:boolean|null=null;
  if(action==='create'){
    if(typeof body.title!=='string'||!body.title.trim()||body.title.trim().length>100||/[\u0000-\u001f]/.test(body.title)||!validPng(body.png))return res.status(422).json({error:'Invalid title or image'});
    title=body.title.trim();png=body.png;
  }
  if(action==='like'){
    if(typeof body.liked!=='boolean')return res.status(422).json({error:'Invalid reaction'});
    liked=body.liked;
  }
  const metadata=user.user_metadata||{};
  const profileName=typeof metadata.full_name==='string'?metadata.full_name:typeof metadata.name==='string'?metadata.name:'';
  const authorName=profileName.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,80)||'Member';
  const founder=Boolean(user.email_confirmed_at&&user.email?.toLowerCase()==='mascarl3131@gmail.com');
  const {data,error}=await getAdminSupabase().rpc('family_artwork_operation',{
    p_user:user.id,p_family:family,p_founder:founder,p_action:action,p_artwork:validId(id)?id:null,
    p_title:title,p_author_name:authorName,p_png:png,p_liked:liked,p_page:page
  });
  if(error||typeof data?.status!=='string')return res.status(503).json({error:'Gallery unavailable'});
  if(data.status==='forbidden'||data.status==='premium')return res.status(403).json({error:'Family or Premium access required'});
  if(data.status==='not_found')return res.status(404).json({error:'Artwork not found'});
  if(data.status==='limit')return res.status(409).json({error:'Artwork limit reached',code:'limit'});
  if(data.status==='invalid')return res.status(422).json({error:'Invalid artwork'});
  if(data.status!=='ok')return res.status(503).json({error:'Gallery unavailable'});
  if(action==='list'){
    if(!Array.isArray(data.artworks)||typeof data.hasMore!=='boolean')return res.status(503).json({error:'Invalid gallery response'});
    return res.status(200).json({artworks:data.artworks,hasMore:data.hasMore});
  }
  if(action==='get')return validPng(data.png)?res.status(200).json({png:data.png}):res.status(503).json({error:'Invalid image'});
  if(action==='create')return validId(data.id)?res.status(201).json({id:data.id}):res.status(503).json({error:'Invalid artwork'});
  if(action==='like')return typeof data.liked==='boolean'&&Number.isSafeInteger(data.likes)&&data.likes>=0?res.status(200).json({liked:data.liked,likes:data.likes}):res.status(503).json({error:'Invalid reaction'});
  return res.status(200).json({ok:true});
}
