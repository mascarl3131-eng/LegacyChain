import type { ApiRequest, ApiResponse } from './http.js';
import { getAdminSupabase, getAuthenticatedUser } from './server.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const prefix = 'data:image/png;base64,';
export const muralMax = 2800000;
// Accept only a bounded PNG container; no URLs, SVG, HTML or user metadata.
export function validMuralPng(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > muralMax || !value.startsWith(prefix)) return false;
  const encoded = value.slice(prefix.length);
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false;
  const png = Buffer.from(encoded, 'base64');
  if (png.toString('base64') !== encoded || png.length < 45 ||
      png.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(8) !== 13 || png.toString('ascii',12,16) !== 'IHDR') return false;
  const width=png.readUInt32BE(16), height=png.readUInt32BE(20);
  if (!width || !height || width>2200 || height>1800 || width*height>3000000) return false;
  let offset=8, chunks=0, imageData=false;
  while(offset+12<=png.length && chunks++<10000) {
    const size=png.readUInt32BE(offset), end=offset+12+size;
    if(end>png.length) return false;
    const type=png.toString('ascii',offset+4,offset+8);
    if (!/^[A-Za-z]{4}$/.test(type)) return false;
    if(type==='IDAT') imageData=true;
    if(type==='IEND') return imageData && size===0 && end===png.length;
    offset=end;
  }
  return false;
}
export default async function muralHandler(req:ApiRequest,res:ApiResponse) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='GET' && req.method!=='PUT') return res.status(405).json({error:'Method not allowed'});
  // Never accept a token or author identity from the request body.
  if(!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({error:'Authentication required'});
  const user=await getAuthenticatedUser(req);
  if(!user) return res.status(401).json({error:'Authentication required'});
  const isWrite=req.method==='PUT';
  const familyId=isWrite?req.body?.familyId:new URL(req.url||'/','https://thechainlegacy.com').searchParams.get('familyId');
  if(typeof familyId!=='string'||!uuid.test(familyId)) return res.status(400).json({error:'Invalid family'});
  const expected=isWrite?req.body?.expectedRevision:null;
  const png=isWrite?req.body?.png:null;
  if(isWrite && (expected!==null && (typeof expected!=='string'||!uuid.test(expected)))) return res.status(428).json({error:'Reload before sharing'});
  if(isWrite && !validMuralPng(png)) return res.status(422).json({error:'Invalid or oversized PNG'});
  const founder=Boolean(user.email_confirmed_at && user.email?.toLowerCase()==='mascarl3131@gmail.com');
  const {data,error}=await getAdminSupabase().rpc('family_mural_operation',{
    p_user:user.id,p_family:familyId,p_founder:founder,p_write:isWrite,p_expected:expected,p_png:png,
  });
  if(error || typeof data?.status!=='string') return res.status(503).json({error:'Family mural unavailable'});
  switch(data.status){
    case 'forbidden': case 'premium': return res.status(403).json({error:'Family or Premium access required'});
    case 'conflict': return res.status(409).json({error:'Mural changed; review the latest version'});
    case 'invalid': return res.status(422).json({error:'Invalid mural'});
    case 'ok': {
      if(data.mural!==null && (!validMuralPng(data.mural?.png)||typeof data.mural?.revision!=='string'||!uuid.test(data.mural.revision)
        ||typeof data.mural?.updatedAt!=='string'||!Number.isFinite(Date.parse(data.mural.updatedAt)))) return res.status(503).json({error:'Invalid stored mural'});
      return res.status(200).json({mural:data.mural});
    }
    default:return res.status(503).json({error:'Family mural unavailable'});
  }
}
