import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,ctx,next){return next(specifier.replace(/(\/_lib\/server)\.js$/,'$1.ts'),ctx)}});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {default:handler}=await import('../api/family-tree.ts');
const uuid=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const viewer=uuid(1), other=uuid(2), family=uuid(3), outsider=uuid(4), photo=uuid(5), sealed=uuid(6), foreign=uuid(7), wrongAuthor=uuid(8), noPhoto=uuid(9), undated=uuid(10), invalidPath=uuid(11);
const row=(id,extra={})=>({id,author_id:other,photo_path:family+'/'+other+'/photo.png',unlock_year:null,message_type:'standard',family_id:family,...extra});
const photos=[row(photo),row(sealed,{unlock_year:2300}),row(foreign,{family_id:uuid(12)}),row(wrongAuthor,{author_id:viewer}),row(noPhoto,{photo_path:null}),row(undated,{message_type:'capsule'}),row(invalidPath,{photo_path:'https://example.invalid/photo.png'})];
let revision='2026-12-26T00:00:00.000Z';
const original={id:1,n:'Synthetic relative',b:1980,gen:0,userId:other};
let tree={nodes:[original],links:[],updated_at:revision}, writes=0;
globalThis.fetch=async(input,options={})=>{
 const u=new URL(input), p=u.searchParams;assert.equal(u.origin,'https://db.invalid');
 if(u.pathname==='/auth/v1/user')return Response.json({id:new Headers(options.headers).get('authorization')==='Bearer outsider'?outsider:viewer});
 if(u.pathname.endsWith('/family_members')){
  if(p.has('user_id'))return Response.json(p.get('user_id')==='eq.'+outsider?null:{role:'member'});
  return Response.json([{user_id:viewer},{user_id:other}]);
 }
 if(u.pathname.endsWith('/family_messages')){
   const ids=p.get('id').slice(4,-1).split(',');assert.equal(p.get('family_id'),'eq.'+family);
   return Response.json(photos.filter(r=>r.family_id===family&&ids.includes(r.id)));
 }
 assert.ok(u.pathname.endsWith('/family_trees'));
 if(options.method==='PATCH'){writes++;tree=JSON.parse(options.body);revision=tree.updated_at;return Response.json({updated_at:revision});}
 return Response.json(tree);
};
async function call(method,body,expected=200,token='member'){
 const res={setHeader(k,v){assert.equal(v,'private, no-store')},status(code){this.code=code;return this},json(data){this.data=data}};
 await handler({method,url:'/api/family-tree?familyId='+family,body,headers:{authorization:'Bearer '+token}},res);
 assert.equal(res.code,expected,JSON.stringify(res.data));return res.data;
}
const put=async node=>call('PUT',{familyId:family,expectedUpdatedAt:revision,nodes:[node],links:[]});
await put({...original,biography:'  '+ 'A'.repeat(550),portraitMemoryId:photo});
let nodes=(await call('GET')).nodes;
assert.equal(nodes[0].biography.length,500);assert.equal(nodes[0].portraitMemoryId,photo);
assert.ok(!JSON.stringify(tree).includes('photo.png'));
await call('GET',undefined,403,'outsider');
for(const id of [sealed,foreign,wrongAuthor,noPhoto,undated,invalidPath,'https://example.invalid/photo.png']){
 await put({...original,portraitMemoryId:id});
 assert.equal((await call('GET')).nodes[0].portraitMemoryId,undefined);
}
await put({...original,biography:'Biography',portraitMemoryId:photo});
photos[0].unlock_year=2300;
assert.equal((await call('GET')).nodes[0].portraitMemoryId,undefined);
await put({...original,biography:' '});
assert.equal((await call('GET')).nodes[0].biography,undefined);
await call('PUT',{familyId:family,expectedUpdatedAt:revision,nodes:[{...original,userId:viewer}],links:[]},403);
assert.equal(writes,10);
console.log('PASS private membership, persisted biography 500 character cap, valid photo ID only, no foreign/sealed/wrong-author/malformed/media-path leak, stale ID removal, clear, protected account link');
