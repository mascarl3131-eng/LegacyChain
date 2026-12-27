import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
const {PGlite}=await import(process.env.LEGACYCHAIN_PGLITE_MODULE?pathToFileURL(process.env.LEGACYCHAIN_PGLITE_MODULE).href:'@electric-sql/pglite');
const db=new PGlite();
const family=randomUUID(),otherFamily=randomUUID(),author=randomUUID(),relative=randomUUID(),outsider=randomUUID(),otherAuthor=randomUUID();
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLqkAAAAASUVORK5CYII=';
try{
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key);
 create table public.families(id uuid primary key);
 create table public.family_members(family_id uuid references public.families(id) on delete cascade,user_id uuid references auth.users(id) on delete cascade,primary key(family_id,user_id));
 create table public.premium_entitlements(user_id uuid,product_code text,status text);
 grant select,insert,update,delete on public.family_members to service_role; grant select on public.premium_entitlements to service_role;
 grant usage on schema auth to service_role;
 `);
 await db.exec(await readFile(new URL('../supabase/migrations/20261227000044_family_artwork_gallery.sql',import.meta.url),'utf8'));
 for(const id of [author,relative,outsider,otherAuthor])await db.query('insert into auth.users values ($1)',[id]);
 for(const id of [family,otherFamily])await db.query('insert into public.families values ($1)',[id]);
 for(const [f,u] of [[family,author],[family,relative],[otherFamily,otherAuthor],[otherFamily,outsider]])await db.query('insert into public.family_members values ($1,$2)',[f,u]);
 for(const id of [author,otherAuthor])await db.query("insert into public.premium_entitlements values($1,'legacychain_lifetime','active')",[id]);
 const fn='public.family_artwork_operation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';
 async function call(user,f,action,params={}){
  await db.exec('set role service_role');
  try{return (await db.query('select '+fn+' as result',[user,f,false,action,params.id??null,params.title??null,params.name??null,params.png??null,params.liked??null,params.page??0])).rows[0].result}
  finally{await db.exec('reset role');}
 }
 const a=await call(author,family,'create',{title:'A',name:'Artist',png});assert.equal(a.status,'ok');
 const b=await call(otherAuthor,otherFamily,'create',{title:'B',name:'Other',png});assert.equal(b.status,'ok');
 assert.equal((await call(relative,family,'create',{title:'Free',name:'Relative',png})).status,'premium');
 assert.equal((await call(outsider,family,'list')).status,'forbidden');
 assert.equal((await call(outsider,family,'get',{id:a.id})).status,'forbidden');
 assert.equal((await call(relative,family,'get',{id:b.id})).status,'not_found');
 assert.equal((await call(relative,family,'like',{id:b.id,liked:true})).status,'not_found');
 assert.equal((await call(relative,family,'delete',{id:a.id})).status,'forbidden');
 const list=await call(relative,family,'list');assert.equal(list.artworks.length,1);assert.equal(list.artworks[0].id,a.id);assert.equal('png' in list.artworks[0],false);assert.equal(list.artworks[0].own,false);
 assert.equal((await call(relative,family,'get',{id:a.id})).png,png);
 assert.equal((await call(relative,family,'like',{id:a.id,liked:true})).likes,1);
 assert.equal((await call(relative,family,'like',{id:a.id,liked:true})).likes,1);
 assert.equal((await call(author,family,'list')).artworks[0].likes,1);
 assert.equal((await call(relative,family,'like',{id:a.id,liked:false})).likes,0);
 await call(relative,family,'like',{id:a.id,liked:true});
 await db.query('delete from public.family_members where family_id=$1 and user_id=$2',[family,relative]);
 assert.equal((await call(relative,family,'get',{id:a.id})).status,'forbidden');
 assert.equal((await call(author,family,'list')).artworks[0].likes,0);
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  try{
   await assert.rejects(()=>db.query('select png from public.family_artworks'),/permission denied/i);
   await assert.rejects(()=>db.query('select '+fn,[author,family,true,'list',null,null,null,null,null,0]),/permission denied/i);
  }finally{await db.exec('reset role');}
 }
 assert.equal((await call(author,family,'delete',{id:a.id})).status,'ok');
 assert.equal((await call(author,family,'list')).artworks.length,0);
 assert.equal((await call(otherAuthor,otherFamily,'get',{id:b.id})).png,png);
 console.log('PASS isolated PostgreSQL: actual migration, private grants+RLS, membership, Premium uploads, family-only images and likes, revocation, author-only deletion.');
}finally{await db.close()}
