import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {chromium,devices,webkit} from 'playwright';
import {createServer} from 'vite';
import {relativeMemberLabel} from '../src/lib/treeRelationships.ts';

const node=(id,gen)=>({id,gen,n:'Test '+id,b:1980,x:0,y:0});
const nodes=[node(1,0),node(2,1),node(3,2),node(4,1),node(5,1),node(6,2),node(7,3),node(8,5)];
const links=[[1,2],[1,4],[2,3],[5,3],[3,7],[4,6],[2,5]];
const relation=(m,r)=>relativeMemberLabel(m,r,nodes,links);
assert.equal(relation(1,3),'grandparent');
assert.equal(relation(3,1),'treeGrandchild');
assert.equal(relation(1,7),'treeAncestor');
assert.equal(relation(7,1),'treeDescendant');
assert.equal(relation(2,4),'sibling');
assert.equal(relation(4,3),'treeAuntUncle');
assert.equal(relation(3,4),'treeNieceNephew');
assert.equal(relation(3,6),'treeCousin');
assert.equal(relation(5,2),'treeSameGeneration');
assert.equal(relation(2,3),'parent');
assert.equal(relation(3,2),'child');
assert.equal(relation(8,2),null);
assert.equal(relation(2,2),'treeReferencePerson');

process.env.VITE_SUPABASE_URL='https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY='local-fixture-not-a-real-key';
const origin='http://127.0.0.1:4263';
const out=join(process.env.LEGACYCHAIN_QA_DIR || join(homedir(),'LegacyChain-QA'),'tree-generations');
mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4263,strictPort:true}});
await server.listen();
try{
 for(const c of [
  {engine:chromium,options:{viewport:{width:1440,height:900},locale:'en-US'},lang:'en',nav:'.workspace-sidebar'},
  {engine:webkit,options:{...devices['iPhone 15'],locale:'fr-FR'},lang:'fr',nav:'.mobile-tab-bar'},
 ]){
  const browser=await c.engine.launch();
  try{
   const context=await browser.newContext({...c.options,serviceWorkers:'block',reducedMotion:'reduce'});
   await context.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin)return r.abort();
     if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],countryCounts:{},total:0}});
     return r.continue();
   });
   await context.addInitScript(lang=>{
    localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme','heritage');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language',lang);
   },c.lang);
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);
   await page.getByRole('button',{name:/continue without an account|continuer sans compte/i}).click();
   await page.getByRole('button',{name:/^Heritage |^Héritage /}).first().click();
   const intro=page.locator('.workspace-intro');await intro.waitFor();await intro.locator('button').first().click();
   await page.locator(c.nav).getByRole('button',{name:/Family Tree|Arbre généalogique/i}).click();
   const canvas=page.getByTestId('tree-pan-canvas');await canvas.waitFor();
   const cards=canvas.locator('.tree-member-card');
   assert.equal(await cards.count(),6);
   await page.screenshot({path:join(out,c.lang+'-overview.png'),animations:'disabled'});
   const levels=await canvas.locator('.tree-generation-row>span').allTextContents();
   assert.deepEqual(levels,c.lang==='fr'?['Génération 1','Génération 2','Génération 3']:['Generation 1','Generation 2','Generation 3']);
   await cards.filter({hasText:'Lucas Doe'}).click();
   assert.match(await page.locator('.tree-reference-bar').innerText(),/Lucas Doe/);
   assert.equal(await cards.filter({hasText:'Robert Doe'}).locator('.tree-relative-label').innerText(),c.lang==='fr'?'Grand-parent':'Grandparent');
   await page.screenshot({path:join(out,c.lang+'-reference.png'),animations:'disabled'});
   await cards.filter({hasText:'Robert Doe'}).click();
   assert.match(await page.locator('.tree-reference-bar').innerText(),/Robert Doe/);
   assert.equal(await cards.filter({hasText:'Lucas Doe'}).locator('.tree-relative-label').innerText(),c.lang==='fr'?'Petit-enfant':'Grandchild');
   await page.locator('.tree-reference-bar button').click();
   assert.equal(await canvas.locator('.tree-relative-label').count(),0);
   await page.locator('.tree-search-row button').click();
   assert.equal(await page.locator('.tree-list-generation').count(),3);
   assert.equal(await page.locator('.tree-list-member').count(),6);
   await page.locator('.tree-list-member').filter({hasText:'Lucas Doe'}).click();
   assert.match(await page.locator('.tree-reference-bar').innerText(),/Lucas Doe/);
   // Centering, changing views and selection must not create or rewrite a guest tree.
   const recordExists=await page.evaluate(async()=>{const req=indexedDB.open('legacychain-vault');const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});try{if(!db.objectStoreNames.contains('records'))return false;const r=db.transaction('records').objectStore('records').get('legacychain-guest-tree');return await new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(!!r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}});
   assert.equal(recordExists,false,'Navigation alone must not persist a tree');
   assert.equal(errors.length,0,errors.join('\n'));
   console.log(c.lang+' generational visual navigation passed');
  }finally{await browser.close()}
 }
}finally{await server.close()}
