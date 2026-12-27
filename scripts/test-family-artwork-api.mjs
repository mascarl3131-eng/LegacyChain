import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {randomUUID} from 'node:crypto';
registerHooks({resolve(specifier,ctx,next){return next(specifier.replace(/(\/(?:_lib\/)?(?:server|family-mural|family-artworks))\.js$/,'$1.ts'),ctx)}});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {default:handler}=await import('../api/family-books.ts');
const family=randomUUID(),other=randomUUID(),member=randomUUID(),free=randomUUID(),outsider=randomUUID(),artwork=randomUUID();
const users={member,free,outsider};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLqkAAAAASUVORK5CYII=';
let rpc=0,last=null;
globalThis.fetch=async(input,opts={})=>{
 const u=new URL(input);assert.equal(u.origin,'https://db.invalid');
 if(u.pathname==='/auth/v1/user'){
   const token=new Headers(opts.headers).get('authorization')?.replace('Bearer ','');
   return users[token]?Response.json({id:users[token],email:'fixture@example.invalid',user_metadata:{full_name:'Verified display'}}):Response.json({message:'invalid'},{status:401});
 }
 assert.equal(u.pathname,'/rest/v1/rpc/family_artwork_operation');rpc++;
 const p=JSON.parse(opts.body);last=p;assert.equal(p.p_founder,false);assert.equal(p.p_author_name,'Verified display');
 if(p.p_family!==family||p.p_user===outsider)return Response.json({status:'forbidden'});
 if(p.p_action==='create'&&p.p_user===free)return Response.json({status:'premium'});
 if(p.p_artwork&&p.p_artwork!==artwork)return Response.json({status:'not_found'});
 if(p.p_action==='list')return Response.json({status:'ok',artworks:[],hasMore:false});
 if(p.p_action==='get')return Response.json({status:'ok',png});
 if(p.p_action==='create')return Response.json({status:'ok',id:artwork});
 if(p.p_action==='like')return Response.json({status:'ok',likes:p.p_liked?1:0,liked:p.p_liked});
 return Response.json({status:'ok'});
};
async function call(method,body,expected=200,token='member',query='&familyId='+family){
 const res={setHeader(k,v){assert.equal(k,'Cache-Control');assert.equal(v,'private, no-store')},status(code){this.code=code;return this},json(data){this.data=data}};
 await handler({method,url:'/api/family-books?resource=artworks'+query,body,headers:token?{authorization:'Bearer '+token}:{}},res);
 assert.equal(res.code,expected,JSON.stringify(res.data));return res.data;
}
await call('GET',null,401,'');await call('GET',null,401,'invalid');await call('GET',null,403,'outsider');
assert.deepEqual(await call('GET',null,200,'free'),{artworks:[],hasMore:false});
await call('GET',null,403,'member','&familyId='+other);
await call('GET',null,200,'free','&familyId='+family+'&artworkId='+artwork);
assert.equal(last.p_user,free);
let previous=rpc;
await call('POST',{familyId:family,title:'X',png:'https://example.invalid'},422);
await call('POST',{familyId:family,title:'X',png:'data:image/svg+xml;base64,abc'},422);
await call('PUT',{familyId:family,artworkId:artwork,liked:'true'},422);
await call('GET',null,400,'member','&familyId='+family+'&page=-1');
assert.equal(rpc,previous);
await call('POST',{familyId:family,title:'Art',png,userId:outsider,authorName:'Impersonation'},201);
assert.equal(last.p_user,member);assert.equal(last.p_author_name,'Verified display');
await call('POST',{familyId:family,title:'Art',png},403,'free');
assert.deepEqual(await call('PUT',{familyId:family,artworkId:artwork,liked:true},200,'free'),{liked:true,likes:1});
assert.deepEqual(await call('PUT',{familyId:family,artworkId:artwork,liked:false},200,'free'),{liked:false,likes:0});
await call('DELETE',{familyId:family,artworkId:artwork},200);
console.log('PASS gallery API: no-store, JWT identity, family scope, bounded image, Premium uploads, explicit like/unlike and deletion.');
