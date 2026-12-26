import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readdirSync} from 'node:fs';
const db=new PGlite({extensions:{pgcrypto}});
const migration=name=>readFileSync('supabase/migrations/'+name+'.sql','utf8');
const id=n=>'00000000-0000-4000-8000-00000000000'+n;
const [f,a,b,c,d]=[1,2,3,4,5].map(id);
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users(id uuid primary key);
insert into auth.users values ('${a}'),('${b}'),('${c}'),('${d}');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
grant usage on schema auth,storage to authenticated,service_role;
create table storage.objects(id int,bucket_id text,name text);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
alter table storage.objects enable row level security;
grant select on storage.objects to authenticated;
create publication supabase_realtime;
`);
const migrations = readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort();
// Preserve published migration IDs. Family storage references families, so
// the historical same-day files must run in dependency order on a fresh DB.
assert.ok(migrations.includes('20260621_family_spaces.sql'));
assert.ok(migrations.includes('20260621_family_messages_storage.sql'));
const move=migrations.splice(migrations.indexOf('20260621_family_spaces.sql'),1);
migrations.splice(migrations.indexOf('20260621_family_messages_storage.sql'),0,...move);
const connectUpgrade = [
  '20261225230743_legacychain_connect.sql',
  '20261225233010_connect_country_consent.sql'
];
const muralUpgrade='20261226033539_family_shared_mural.sql';
assert.deepEqual(migrations.slice(-3),[...connectUpgrade,muralUpgrade]);
async function apply(filename) {
  try {await db.exec(migration(filename.slice(0,-4)));console.log('OK',filename);}
  catch(error){console.error('FAILED',filename,error.message);await db.close();process.exit(1);}
}
for(const filename of migrations.slice(0,-3)) await apply(filename);
assert.equal((await db.query("select count(*)::int n from pg_tables where schemaname='public' and rowsecurity")).rows[0].n,15);
assert.equal((await db.query("select count(*)::int n from pg_publication_tables where pubname='supabase_realtime' and tablename='premium_entitlements'")).rows[0].n,1);
await db.exec(`
insert into families(id,name,owner_id) values('${f}','QA','${a}');
insert into family_members(family_id,user_id,role) values ('${f}','${a}','owner'),('${f}','${b}','member');
insert into family_invitations(family_id,created_by,token_hash,invited_email,role) values
 ('${f}','${a}','email','qa@example.invalid','admin'),('${f}','${a}','open',null,'member'),
 ('${f}','${b}','revoked',null,'member'),('${f}','${a}','oldadmin',null,'admin'),('${f}','${a}','expired',null,'member');
update family_invitations set expires_at=now()-interval '1 day' where token_hash='expired';
insert into family_messages(family_id,author_id,author_name,message,emotion,message_type,unlock_year,video_path)
 select '${f}','${a}','QA',n::text,'love',case when n=1 then 'standard' else 'capsule' end,
 case when n=3 then 2250 when n=4 then 2020 else null end,'${f}/${a}/'||n from generate_series(1,4) n;
insert into storage.objects select n,'family-media','${f}/${a}/'||n from generate_series(1,4) n;
`);
const rows=async sql=>(await db.query(sql)).rows;
// Simulate the upgrade of a populated pre-Connect installation, never the hosted database.
await db.exec(`
insert into public.premium_entitlements(user_id,stripe_checkout_session_id) values ('${a}','qa_checkout');
insert into public.premium_purchases(session_id,user_id,purchased_at,status) values ('qa_checkout','${a}',now(),'active');
insert into public.premium_checkouts(user_id) values ('${b}');
insert into public.family_books(family_id,author_id,author_name,data) values ('${f}','${a}','QA','{"fixture":"chapter"}');
insert into public.family_trees(family_id,nodes,links,updated_by) values ('${f}','[{"fixture":"member"}]','[]','${a}');
insert into public.family_journeys(family_id,cities,cars,updated_by) values ('${f}','[{"fixture":"city"}]','[]','${a}');
insert into public.humanity_messages(id,author_id,display_name,country,message,emotion,audience)
 values ('${id(7)}','${a}','QA','France','Public fixture','hope','humanity');
insert into public.humanity_reactions(message_id,user_id,reaction) values ('${id(7)}','${b}','love');
insert into public.humanity_reports(message_id,reporter_id,reason) values ('${id(7)}','${b}','Fixture report');
insert into public.bug_reports(reporter_id,category,description) values ('${a}','data','Fixture ticket');
insert into public.page_views(created_at) values(now());
`);
const oldTables=(await rows("select tablename from pg_tables where schemaname='public' order by tablename")).map(r=>r.tablename);
assert.equal(oldTables.length,15);
const snapshot=async()=>Object.fromEntries(await Promise.all([...oldTables.map(t=>['public',t]),['auth','users'],['storage','objects'],['storage','buckets']].map(async ([schema,table])=>{
  const key=schema+'.'+table;
  const values=await rows('select to_jsonb(t) as data from "'+schema+'"."'+table+'" t order by to_jsonb(t)::text');
  assert.ok(values.length>0,'Missing upgrade fixture for '+key);
  return [key,values];
})));
const prior=await snapshot();
for(const filename of connectUpgrade) await apply(filename);
assert.deepEqual(await snapshot(),prior,'Connect upgrade changed existing synthetic records');
assert.equal((await rows("select count(*)::int n from pg_tables where schemaname='public' and rowsecurity"))[0].n,18);
console.log('Connect upgrade: all existing 15 public tables, users and media metadata unchanged.');
await apply(muralUpgrade);
assert.deepEqual(await snapshot(),prior,'Mural migration changed legacy records');
assert.equal((await rows("select count(*)::int n from pg_tables where schemaname='public' and rowsecurity"))[0].n,19);
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLqkAAAAASUVORK5CYII=';
const mural=async(user,write=false,expected=null,image=null,founder=false)=>
  (await db.query('select public.family_mural_operation($1,$2,$3,$4,$5,$6) result',[user,f,founder,write,expected,image])).rows[0].result;
for(const role of ['anon','authenticated']){
  assert.equal((await db.query("select has_table_privilege($1,'public.family_murals','select') allowed",[role])).rows[0].allowed,false);
  assert.equal((await db.query("select has_function_privilege($1,'public.family_mural_operation(uuid,uuid,boolean,boolean,uuid,text)','execute') allowed",[role])).rows[0].allowed,false);
}
await db.exec('set role service_role');
assert.deepEqual(await mural(a),{status:'ok',mural:null});
assert.deepEqual(await mural(c,false,null,null,true),{status:'forbidden'});
assert.deepEqual(await mural(b),{status:'premium'});
assert.deepEqual(await mural(b,true,null,png),{status:'premium'});
assert.deepEqual(await mural(a,true,null,'bad_image'),{status:'invalid'});
const first=await mural(a,true,null,png);assert.equal(first.status,'ok');assert.equal(first.mural.png,png);
assert.deepEqual(await mural(a,true,null,png),{status:'conflict'});
assert.deepEqual(await mural(c,true,first.mural.revision,png,true),{status:'forbidden'});
await db.exec('reset role');
await db.exec("insert into public.premium_entitlements(user_id,stripe_checkout_session_id) values ('"+b+"','mural_qa_checkout')");
await db.exec('set role service_role');
assert.deepEqual(await mural(b),first);
const next=await mural(b,true,first.mural.revision,png);assert.equal(next.status,'ok');assert.notEqual(next.mural.revision,first.mural.revision);
assert.deepEqual(await mural(a,true,first.mural.revision,png),{status:'conflict'});
assert.deepEqual(await mural(a),next);
await db.exec('reset role');
await db.exec("update public.premium_entitlements set status='revoked' where user_id='"+b+"'");
await db.exec('set role service_role');
assert.deepEqual(await mural(b),{status:'premium'});
await db.exec('reset role');
console.log('Mural upgrade: existing data unchanged, RLS/service-only RPC, membership, Premium, two-device version checks, stale writes and revoked Premium passed.');
for (const role of ['anon','authenticated']) {
 const permissions=await rows("select has_function_privilege('"+role+"','public.accept_family_invitation(text,uuid,text)','execute') can");
 assert.equal(permissions[0].can,false);
 assert.equal((await rows("select has_table_privilege('"+role+"','public.family_trees','select') can"))[0].can,false);
}
for(const [user,expected] of [[a,[1,2,3,4]],[b,[1,4]],[c,[]]]) {
 await db.exec("set app.uid='"+user+"';set role authenticated;");
 assert.deepEqual((await rows('select message::int n from family_messages order by n')).map(r=>r.n),expected);
 assert.deepEqual((await rows('select id from storage.objects order by id')).map(r=>r.id),expected);
 await db.exec('reset role');
}
console.log('RLS: author, relative, outsider; normal, sealed, undated and opened messages and media passed.');
await db.exec('set role service_role');
async function accept(hash,user,email=null){
 return (await db.query('select public.accept_family_invitation($1,$2,$3) f',[hash,user,email])).rows[0].f;
}
for(const hash of ['revoked','expired','oldadmin','missing','email'])assert.equal(await accept(hash,c),null);
assert.equal(await accept('email',c,'other@example.invalid'),null);
assert.equal(await accept('open',a),null);
assert.equal(await accept('open',b),null);
assert.equal(await accept('email',c,'QA@example.invalid'),f);
assert.equal(await accept('open',d),f);
assert.equal(await accept('open',c),null);
assert.deepEqual((await rows('select role from family_members order by user_id')).map(r=>r.role),['owner','member','admin','member']);
assert.equal((await rows('select id from family_invitations where accepted_at is not null')).length,2);
console.log('Service-only RPC: confirmed email, invalid issuer, expiry, replay and role preservation passed.');
// Disposable in-memory PGlite only. Check residual data before designing erasure.
await db.exec('reset role');
await assert.rejects(db.exec("delete from auth.users where id='"+a+"'"), e=>e.constraint==='families_owner_id_fkey');
await db.exec(`
insert into bug_reports(reporter_id,contact_email,description,category,status,created_at)
 values ('${c}','qa@example.invalid','Test retention','data','closed',now()-interval '91 days'),
 ('${b}',null,'Still open','data','new',now()-interval '91 days');
insert into humanity_messages(author_id,display_name,country,message,emotion,audience)
 values ('${c}','Fixture','France','Test public','hope','humanity');
insert into page_views(created_at) values(now()-interval '31 days'),(now());
update family_invitations set expires_at=now()-interval '31 days' where token_hash='expired';
delete from auth.users where id='${c}';
`);
assert.deepEqual(await rows("select reporter_id,contact_email from bug_reports where status='closed'"),
 [{reporter_id:null,contact_email:'qa@example.invalid'}]);
assert.deepEqual(await rows("select author_id,display_name from humanity_messages where message='Test public' and status='published'"),
 [{author_id:null,display_name:'Fixture'}]);
assert.equal((await rows("select 1 from family_members where user_id='"+c+"'")).length,0);
assert.deepEqual(await rows(readFileSync('supabase/tests/retention-review.sql','utf8')),
 [{old_visits:1,old_invites:1,tickets_to_review:1}]);
console.log('Local deletion simulated: owner protected, membership removed, residual public content and contact confirmed. Aggregate review passed.');
await db.close();
