import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
registerHooks({resolve(specifier,context,next){return next(specifier.replace(/(\/(?:server|moderation))\.js$/,'$1.ts'),context)}});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture'});
const {default:feed}=await import('../api/humanity-messages.ts');
const {PGlite}=await import(process.env.LEGACYCHAIN_PGLITE_MODULE?pathToFileURL(process.env.LEGACYCHAIN_PGLITE_MODULE).href:'@electric-sql/pglite');
const db=new PGlite(),author=randomUUID(),outsider=randomUUID();
const RealDate=Date, year=new RealDate().getUTCFullYear(), future=year+1;
let tick=RealDate.UTC(future,0,1)-1;
globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[tick]))}static now(){return tick}};
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
 for(const name of ['20260620_humanity_voices.sql','20260627_humanity_unlock_year.sql','202612180001_public_voice_unlock_year.sql']){
  const sql=await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
  await db.exec(sql.replace(/create extension if not exists pgcrypto;/i,''));
 }
 await db.exec('grant select on public.humanity_messages to anon,authenticated;');
 for(const id of [author,outsider])await db.query('insert into auth.users values($1)',[id]);
 const rows=[
  ['ordinary',null,'public','published'],
  ['capsule-before',future,'public','published'],
  ['older-opened',year,'public','published'],
  ['later-capsule',future+1,'public','published'],
  ['private-capsule',future,'family','published'],
  ['review-capsule',future,'public','review']
 ];
 for(const [message,lock,visibility,status] of rows)await db.query('insert into humanity_messages(author_id,country,country_code,message,emotion,audience,visibility,status,unlock_year,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[author,'France','FR',message,'hope','future',visibility,status,lock,year+'-01-01T00:00:00Z']);
 // Actual deployed-version RLS, tested with a real PostgreSQL engine at its current UTC year.
 await db.exec("set timezone='UTC';set role anon;");
 assert.deepEqual((await db.query('select message from humanity_messages order by message')).rows.map(r=>r.message),['older-opened','ordinary']);
 await db.exec('reset role;');
 // PostgREST fixture: converts the actual API filters into SQL against the isolated database.
 globalThis.fetch=async(input,options)=>{
  const u=new URL(input),p=u.searchParams;assert.equal(u.origin,'https://db.invalid');
  if(u.pathname==='/auth/v1/user'){
   const token=new Headers(options.headers).get('authorization');
   const id=token==='Bearer author'?author:token==='Bearer outsider'?outsider:null;
   return id?Response.json({id,email:'fixture@example.invalid'}):Response.json({message:'invalid'},{status:401});
  }
  if(u.pathname.includes('/rpc/'))return Response.json([]);
  if(u.pathname.endsWith('/humanity_reactions'))return Response.json([]);
  assert.ok(u.pathname.endsWith('/humanity_messages'));
  const clauses=[],args=[];
  const add=(fragment,value)=>{args.push(value);clauses.push(fragment.replace('?', '$'+args.length))};
  for(const [key,value] of p){
   if(['visibility','status','country','emotion','audience'].includes(key)&&value.startsWith('eq.'))add(key+'=?',value.slice(3));
   if(key==='unlock_year'){
    if(value==='not.is.null')clauses.push('unlock_year is not null');
    else if(value.startsWith('lte.'))add('unlock_year<=?',Number(value.slice(4)));
    else if(value.startsWith('gt.'))add('unlock_year>?',Number(value.slice(3)));
   }
   if(key==='or'){
    const m=value.match(/^\(unlock_year\.is\.null,unlock_year\.lte\.(\d+)(?:,author_id\.eq\.([a-f0-9-]+))?\)$/);
    assert.ok(m,'unexpected public visibility filter '+value);
    args.push(Number(m[1]));
    let expression='(unlock_year is null or unlock_year<=$'+args.length;
    if(m[2]){args.push(m[2]);expression+=' or author_id=$'+args.length;}
    clauses.push(expression+')');
   }
  }
  const where=clauses.length?' where '+clauses.join(' and '):'';
  const count=Number((await db.query('select count(*) as n from humanity_messages'+where,args)).rows[0].n);
  const headers={'Content-Range':count?'0-'+(count-1)+'/'+count:'*/0'};
  if(options.method==='HEAD')return new Response(null,{status:200,headers});
  const data=(await db.query('select * from humanity_messages'+where+' order by created_at desc,id',args)).rows;
  return Response.json(data,{headers});
 };
 async function call(token,query=''){
  const res={setHeader(k,v){this.cache=v},status(code){this.code=code;return this},json(payload){this.payload=payload}};
  await feed({method:'GET',headers:token?{authorization:'Bearer '+token}:{},url:'/api/humanity-messages'+query},res);
  assert.equal(res.code,200);assert.equal(res.cache,'private, no-store');return res.payload;
 }
 const visible=d=>d.messages.map(r=>r.message).sort();
 for(const token of [undefined,'outsider']){
  const before=await call(token);
  assert.equal(before.currentYear,year);
  assert.deepEqual(before.capsuleCounts,{sealed:2,opened:1});
  assert.deepEqual(visible(before),['older-opened','ordinary']);
  assert.deepEqual(visible(await call(token,'?capsules=opened')),['older-opened']);
 }
 assert.deepEqual(visible(await call('author')),['capsule-before','later-capsule','older-opened','ordinary']);
 tick++;
 for(const token of [undefined,'outsider','author']){
  const after=await call(token);
  assert.equal(after.currentYear,future);
  assert.deepEqual(after.capsuleCounts,{sealed:1,opened:2});
  assert.ok(visible(after).includes('capsule-before'));
  assert.equal(visible(after).includes('private-capsule'),false);
  assert.equal(visible(after).includes('review-capsule'),false);
  assert.deepEqual(visible(await call(token,'?capsules=opened')),['capsule-before','older-opened']);
 }
 console.log('PASS actual isolated PostgreSQL RLS, production API UTC boundary at 23:59:59.999 -> 00:00:00.000, guest and authenticated, author preview, aggregate counts, private/review excluded.');
}finally{globalThis.Date=RealDate;await db.close()}
