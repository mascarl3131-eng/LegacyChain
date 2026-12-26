import { createHash, randomBytes } from 'node:crypto';
import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { getAdminSupabase, getAuthenticatedUser } from './_lib/server.js';

const providers = ['AncestryDNA','23andMe','MyHeritage','FamilyTreeDNA','Other'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const text = (v: unknown, max: number) => typeof v==='string' && v.trim().length>0 && v.trim().length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v) ? v.trim() : null;
const hash = (v: string) => createHash('sha256').update(v).digest('hex');

export default async function handler(req: ApiRequest,res: ApiResponse) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.method!=='GET' && req.method!=='POST') return res.status(405).json({error:'method'});
  try {
    const user = await getAuthenticatedUser(req);
    if (!user || user.is_anonymous || !user.email_confirmed_at) return res.status(401).json({error:'identity'});
    const body = req.body ?? {};
    const action = req.method==='GET' ? 'list' : body.action;
    let payload: Record<string,unknown> = {};
    let token: string | undefined;
    if (action==='create') {
      const label=text(body.label,80), relationship=text(body.relationship,100);
      const cm=body.cm, segments=body.segments;
      if (!label || !relationship || !providers.includes(String(body.provider)) || typeof cm!=='number' || !Number.isFinite(cm) || cm<=0 || cm>7500 || (segments!==null && (typeof segments!=='number'||!Number.isInteger(segments)||segments<1||segments>1000)) || body.consent!==true) return res.status(400).json({error:'invalid'});
      token=randomBytes(32).toString('base64url');
      payload={label,relationship,provider:body.provider,cm,segments,consent:true,hash:hash(token)};
    } else if(action==='accept'){
      const label=text(body.label,80);
      if (!label|| typeof body.token!=='string'|| !/^[A-Za-z0-9_-]{43}$/.test(body.token)||body.consent!==true) return res.status(400).json({error:'invalid'});
      payload={label,hash:hash(body.token),consent:true};
    } else if(action==='confirm'||action==='revoke'||action==='block'||action==='post'||action==='deletePost'||action==='getPhoto'||action==='shareCountry'){
      if(typeof body.id!=='string'||!uuid.test(body.id)) return res.status(400).json({error:'invalid'});
      payload={id:body.id};
      if(action==='confirm'){
        if(body.consent!==true)return res.status(400).json({error:'invalid'});
        payload.consent=true;
      }else if(action==='shareCountry'){
        if(body.consent!==true||(body.country!==null&&(typeof body.country!=='string'||!/^[A-Z]{2}$/.test(body.country))))return res.status(400).json({error:'invalid'});
        payload.country=body.country;payload.consent=true;
      }else if(action==='post'){
        const message=text(body.body,1200);
        if(!message || !['ancestor','memory','photo'].includes(String(body.kind))) return res.status(400).json({error:'invalid'});
        Object.assign(payload,{kind:body.kind,body:message});
        if(body.kind==='photo'){
          if(typeof body.photo!=='string'||body.photo.length>350000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(body.photo))return res.status(400).json({error:'invalid'});
          const bytes=Buffer.from(body.photo,'base64');
          if(bytes.length>262144||bytes.length<100||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length - 2]!==255||bytes[bytes.length - 1]!==217)return res.status(400).json({error:'invalid'});
          payload.photo=body.photo;
        }
      }else if(action==='deletePost'||action==='getPhoto'){
        if(typeof body.postId!=='string'||!uuid.test(body.postId)) return res.status(400).json({error:'invalid'});
        payload.postId=body.postId;
      }
    }else if(action!=='list')return res.status(400).json({error:'invalid'});
    const {data,error}=await getAdminSupabase().rpc('connect_operation',{p_user:user.id,p_action:action,p:payload});
    if(error) return res.status(error.code==='23505'||error.code==='23514'?409:503).json({error:'unavailable'});
    if(data===null)return res.status(409).json({error:'unavailable'});
    return res.status(200).json(action==='list'?{bridges:data}:token?{...data,token}:data);
  }catch{return res.status(503).json({error:'unavailable'});}
}
