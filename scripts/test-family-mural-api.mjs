import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {randomUUID} from 'node:crypto';
registerHooks({resolve(specifier,ctx,next){return next(specifier.replace(/(\/(?:_lib\/)?(?:server|family-mural|family-artworks))\.js$/,'$1.ts'),ctx)}});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {default:handler}=await import('../api/family-books.ts');
const {validMuralPng}=await import('../api/_lib/family-mural.ts');
const family=randomUUID(),member=randomUUID(),relative=randomUUID(),outsider=randomUUID(),free=randomUUID();
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLqkAAAAASUVORK5CYII=';
assert.equal(validMuralPng(png),true);
for(const bad of ['https://example.invalid/a.png','data:image/svg+xml;base64,aaaa','data:image/png;base64,iVBORw0KGgo=','data:image/png;base64,'+'A'.repeat(2800000),png+'AAAA'])assert.equal(validMuralPng(bad),false);
const dimensions=Buffer.from(png.split(',')[1],'base64');dimensions.writeUInt32BE(999999,16);assert.equal(validMuralPng('data:image/png;base64,'+dimensions.toString('base64')),false);
let writes=0,stored=null,rpc=0;
const users={member,relative,outsider,free};
globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input);assert.equal(u.origin,'https://db.invalid');
  if(u.pathname==='/auth/v1/user'){
    const token=new Headers(opts.headers).get('authorization')?.replace('Bearer ','');
    return users[token]?Response.json({id:users[token],email:'qa@example.invalid'}):Response.json({message:'invalid'},{status:401});
  }
  assert.equal(u.pathname,'/rest/v1/rpc/family_mural_operation');rpc++;
  const p=JSON.parse(opts.body);assert.equal(p.p_founder,false);
  if(p.p_family!==family||p.p_user===outsider)return Response.json({status:'forbidden'});
  if(p.p_user===free)return Response.json({status:'premium'});
  if(!p.p_write)return Response.json({status:'ok',mural:stored});
  if(p.p_expected!==(stored?.revision??null))return Response.json({status:'conflict'});
  writes++;stored={png:p.p_png,revision:randomUUID(),updatedAt:new Date().toISOString()};
  return Response.json({status:'ok',mural:stored});
};
async function call(method,body,expected=200,token='member'){
  const res={setHeader(k,v){assert.equal(v,'private, no-store')},status(code){this.code=code;return this},json(data){this.data=data}};
  await handler({method,url:'/api/family-books?resource=mural&familyId='+family,body,headers:token?{authorization:'Bearer '+token}:{}},res);
  assert.equal(res.code,expected,JSON.stringify(res.data));return res.data;
}
assert.deepEqual(await call('GET'),{mural:null});
await call('GET',null,403,'outsider');await call('GET',null,403,'free');await call('GET',null,401,'invalid');await call('GET',null,401,'');
await call('POST',{},405);const previousRpc=rpc;
await call('PUT',{familyId:family,png},428);
await call('PUT',{familyId:family,png:'bad',expectedRevision:null},422);
assert.equal(rpc,previousRpc);
const a=(await call('PUT',{familyId:family,png,expectedRevision:null,userId:outsider})).mural;
assert.deepEqual((await call('GET',null,200,'relative')).mural,a);
await call('PUT',{familyId:family,png,expectedRevision:null},409,'relative');
await call('PUT',{familyId:family,png,expectedRevision:a.revision},403,'free');
await call('PUT',{familyId:family,png,expectedRevision:a.revision},403,'outsider');
await call('PUT',{familyId:family,png,expectedRevision:a.revision},200,'relative');
await call('PUT',{familyId:family,png,expectedRevision:a.revision},409);
assert.equal(writes,2);
console.log('PASS shared mural API: bounded PNG, token-bound identity, private cache, member/Premium gates, initial/conditional writes, conflict and no outsider access.');
