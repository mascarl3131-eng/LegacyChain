import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){return next(specifier.replace(/(\/(?:server|moderation|visibility|humanity-reactions|humanity-reports))\.js$/,'$1.ts'),context)}});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {default:react}=await import('../api/humanity-actions.ts');
const {default:feed}=await import('../api/humanity-messages.ts');
const msg='00000000-0000-4000-8000-000000000001', visitor='visitor-a';
let rows=[{id:'legacy',message_id:msg,reaction:'hope',visitor_id:visitor,user_id:null},{id:'b',message_id:msg,reaction:'love',visitor_id:'visitor-b',user_id:null}], failed=false, hidden=false, seq=0, reports=[];
const matching=(r,p)=>['id','message_id','user_id','visitor_id','reaction'].every(k=>!p.has(k)||p.get(k)==='eq.'+r[k]||p.get(k)==='is.null'&&r[k]===null||p.get(k)==='in.('+r[k]+')');
globalThis.fetch=async(input,options)=>{
 const u=new URL(input),p=u.searchParams;assert.equal(u.origin,'https://db.invalid');
 if(u.pathname==='/auth/v1/user')return new Headers(options.headers).get('authorization')==='Bearer account'?Response.json({id:'account-id',email:'account@example.invalid'}):Response.json({message:'invalid'},{status:401});
 if(u.pathname.includes('/rpc/'))return Response.json([]);
 if(u.pathname.endsWith('/humanity_messages')){
  if(p.get('select')==='author_id,unlock_year')return Response.json(hidden?[]:[{author_id:'author',unlock_year:null}]);
  if(p.get('select')==='reaction_count')return Response.json({reaction_count:rows.length});
  return Response.json([{id:msg,author_id:'author',reaction_count:rows.length}],{headers:{'Content-Range':'0-0/1'}});
 }
 if(u.pathname.endsWith('/humanity_reports')){
  if(failed)return Response.json({message:'internal fixture error'},{status:500});
  if(options.method==='POST'){reports.push({id:'report-'+(++seq),...JSON.parse(options.body)});return new Response(null,{status:201});}
  return Response.json(reports.filter(r=>['message_id','reporter_id','visitor_id'].every(k=>!p.has(k)||p.get(k)==='eq.'+r[k])).map(r=>({id:r.id})));
 }
 assert.ok(u.pathname.endsWith('/humanity_reactions'));
 if(failed)return Response.json({message:'database error'},{status:500});
 if(options.method==='POST'){rows.push({id:'new-'+(++seq),...JSON.parse(options.body)});return new Response(null,{status:201});}
 if(options.method==='DELETE'){rows=rows.filter(r=>!matching(r,p));return new Response(null,{status:204});}
 return Response.json(rows.filter(r=>matching(r,p)).map(r=>p.get('select')==='id'?{id:r.id}:{message_id:r.message_id}));
};
async function call(handler,method,body,headers={},expected=200,url='/api/humanity-messages'){
 const res={setHeader(k,v){this.cache=v},status(code){this.code=code;return this},json(payload){this.payload=payload}};
 await handler({method,body,headers,url},res);
 assert.equal(res.code,expected);assert.equal(res.cache,'private, no-store');return res.payload;
}
const like=(active,headers={},expected=200)=>call(react,'POST',{messageId:msg,visitorId:visitor,reaction:'love',active},headers,expected,'/api/humanity-actions?operation=reaction');
const read=(headers={})=>call(feed,'GET',undefined,headers);
assert.equal((await read({'x-legacychain-visitor-id':visitor})).messages[0].viewer_liked,false);
assert.deepEqual(await like(true),{active:true,count:3});
assert.deepEqual(await like(true),{active:true,count:3});
assert.equal((await read({'x-legacychain-visitor-id':visitor})).messages[0].viewer_liked,true);
assert.equal((await read({authorization:'Bearer account','x-legacychain-visitor-id':visitor})).messages[0].viewer_liked,false);
assert.deepEqual(await like(true,{authorization:'Bearer account'}),{active:true,count:4});
assert.equal((await read({authorization:'Bearer account'})).messages[0].viewer_liked,true);
assert.deepEqual(await like(false),{active:false,count:3});
assert.deepEqual(await like(false),{active:false,count:3});
assert.equal(rows.some(r=>r.id==='legacy'),true);
assert.equal(rows.some(r=>r.user_id==='account-id'),true);
assert.equal((await read({'x-legacychain-visitor-id':visitor})).messages[0].viewer_liked,false);
await like(true,{authorization:'Bearer invalid'},401);
failed=true;await like(true,{},500);failed=false;
hidden=true;await like(true,{},404);
assert.equal(rows.length,3);
console.log('PASS: isolated API identity, idempotent likes, persistent state, legacy history, private caching and failure checks.');

hidden=false;
const reportBody={messageId:msg,visitorId:visitor,reason:'Fixture report'};
const sendReport=(url,headers={},expected=201,method='POST')=>call(react,method,reportBody,headers,expected,url);
assert.deepEqual(await sendReport('/api/humanity-actions?operation=report'),{ok:true});
assert.deepEqual(await sendReport('/api/humanity-reports',{},200),{ok:true,duplicate:true});
assert.deepEqual(await sendReport('/api/humanity-reports',{authorization:'Bearer account'}),{ok:true});
assert.equal(reports.length,2);
const before=reports.length;
await sendReport('/api/humanity-actions?operation=report',{authorization:'Bearer invalid'},401);
await sendReport('/api/humanity-actions?operation=invalid',{},404);
await sendReport('/api/humanity-actions?operation=report&operation=reaction',{},404);
await sendReport('/api/humanity-actions?operation=report',{},405,'GET');
hidden=true;await sendReport('/api/humanity-reports',{},404);hidden=false;
failed=true;const problem=await sendReport('/api/humanity-reports',{authorization:'Bearer account'},500);failed=false;
assert.deepEqual(problem,{error:'Report unavailable'});
assert.equal(reports.length,before);
assert.deepEqual(await call(react,'POST',{messageId:msg,visitorId:visitor,reaction:'love',active:true},{},200,'/api/humanity-reactions'),{active:true,count:4});
console.log('PASS: legacy and rewritten routes, reports isolated from likes, duplicate report, invalid token/operation/method, sealed voice, masked database errors.');