import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import {memoriesForProfile,isProfileMemoryReadable} from '../src/lib/profileMemories.ts';
import {profileCopy,profileExtraCopy} from '../src/lib/profileCopy.ts';

const person={id:1,n:'Same Name',b:1980,x:0,y:0,gen:0,userId:'owner'};
const message=(id,authorId,extra={})=>({id,a:'Same Name',y:2025,text:'Synthetic '+id,e:'memory',type:'standard',lock:null,authorId,...extra});
const sample=message('2',undefined);
const sampleMessages=[sample];
assert.deepEqual(memoriesForProfile(person,[message('new','owner'),message('other','stranger'),message('local',undefined)],'owner',false,[]).map(x=>x.id),['new']);
assert.deepEqual(memoriesForProfile({...person,userId:undefined},[message('new','owner')],'owner',false,[]),[]);
assert.deepEqual(memoriesForProfile(person,[sample],null,false,sampleMessages),[]);
assert.deepEqual(memoriesForProfile(person,[sample],null,true,sampleMessages),[sample]);
assert.deepEqual(memoriesForProfile(person,[{...sample,text:'changed'}],null,true,sampleMessages),[]);
assert.deepEqual(memoriesForProfile({...person,id:2},[sample],null,true,sampleMessages),[]);
assert.equal(isProfileMemoryReadable(message('sealed','stranger',{lock:2300}), 'owner'),false);
assert.equal(isProfileMemoryReadable(message('sealed','owner',{lock:2300}), 'owner'),true);
assert.equal(isProfileMemoryReadable(message('legacy','stranger',{type:'capsule',lock:null}), 'owner'),false);
assert.equal(isProfileMemoryReadable(message('open','stranger',{lock:2000}), 'owner'),true);
for(const lang of ['en','fr','es','pt','de','it','ar','zh','ja','ko','ru','hi','sw','nl']){
  assert.ok(Object.values({...profileCopy(lang),...profileExtraCopy(lang)}).every(Boolean));
}
console.log('Identity associations, sealed visibility and all 14 localized profile labels: PASS');

process.env.VITE_SUPABASE_URL='https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY='local-fixture-not-a-real-key';
const origin='http://127.0.0.1:4375';
const out=join(homedir(),'LegacyChain-QA','family-profiles-v2');
mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-profile-v2-test',server:{host:'127.0.0.1',port:4375,strictPort:true}});
await server.listen();
const axePath=join(homedir(),'Downloads','app','LegacyChain-QA-Dec18','quality-01','audit-tools','node_modules','axe-core','axe.min.js');
const cases=[
  {engine:chromium,device:{viewport:{width:1440,height:900},locale:'en-US'},lang:'en',theme:'heritage',nav:'.workspace-sidebar',name:'desktop-heritage'},
  {engine:chromium,device:{viewport:{width:1440,height:900},locale:'fr-FR'},lang:'fr',theme:'paper',nav:'.workspace-sidebar',name:'desktop-paper'},
  {engine:webkit,device:{...devices['iPhone 15'],locale:'fr-FR'},lang:'fr',theme:'heritage',nav:'.mobile-tab-bar',name:'iphone-heritage'},
  {engine:webkit,device:{...devices['iPhone 15'],locale:'en-US'},lang:'en',theme:'paper',nav:'.mobile-tab-bar',name:'iphone-paper'},
];
try {
  for(const c of (process.env.LC_PROFILE_AUTH_ONLY ? [] : cases)){
    const browser=await c.engine.launch();
    try {
      const context=await browser.newContext({...c.device,serviceWorkers:'block',reducedMotion:'reduce'});
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],countryCounts:{},total:0}});
        return route.continue();
      });
      await context.addInitScript(({lang,theme})=>{
        localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language',lang);
      },{lang:c.lang,theme:c.theme});
      const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin);
      await page.getByRole('button',{name:/continue without an account|continuer sans compte/i}).click();
      await page.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage |^Héritage /}).first().click();
      const intro=page.locator('.workspace-intro');if(await intro.isVisible())await intro.locator('button').first().click();
      await page.locator(c.nav).getByRole('button',{name:/Family Tree|Arbre généalogique/i}).click();
      const canvas=page.getByTestId('tree-pan-canvas');await canvas.waitFor();
      const cards=canvas.locator('.tree-member-card');assert.equal(await cards.count(),6);
      await cards.filter({hasText:'Robert Doe'}).click();
      const profile=page.locator('#tree-selected-profile');await profile.waitFor();
      await page.locator('.tree-profile-jump').click();
      assert.equal(await profile.locator('h3').textContent(),'Robert Doe');
      assert.equal(await profile.locator('.member-profile-portrait').textContent(),'RD');
      assert.equal(await profile.locator('.member-profile-memory').count(),1);
      assert.equal(await profile.locator('.member-profile-connections li').count(),3);
      assert.equal(await page.getByLabel(c.lang==='fr'?'PRÉNOM':'FIRST NAME',{exact:true}).inputValue(),'Robert');
      const dimensions=await page.locator('.app-scroll-region').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.client+2,JSON.stringify(dimensions));
      await page.screenshot({path:join(out,c.name+'-profile.png'),animations:'disabled'});
      if(existsSync(axePath)){
        await page.addScriptTag({path:axePath});const violations=await profile.evaluate(async el=>(await window.axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(node=>node.target)})));assert.deepEqual(violations,[]);
      }
      await profile.locator('.member-profile-read').click();const reader=page.locator('dialog[open]');await reader.waitFor();assert.ok((await reader.innerText()).length>0);await reader.getByRole('button',{name:/close|fermer/i}).first().click();await reader.waitFor({state:'hidden'});
      await profile.locator('.member-profile-connections button').filter({hasText:'Sophie Doe'}).click();
      assert.equal(await profile.locator('h3').textContent(),'Sophie Doe');assert.equal(await profile.locator('.member-profile-memory').count(),1);
      assert.equal(await profile.locator('.member-profile-read').count(),0,'Future sealed sample is never disclosed in the profile');
      assert.equal(await profile.locator('.member-profile-memory p').count(),0);
      assert.equal(await errors.length,0,errors.join('\n'));
      // Merely selecting and reading profiles cannot persist or mutate a tree.
      const exists=await page.evaluate(async()=>{const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});const db=await get(indexedDB.open('legacychain-vault'));try{return db.objectStoreNames.contains('records')&&!!await get(db.transaction('records').objectStore('records').get('legacychain-guest-tree'));}finally{db.close();}});
      assert.equal(exists,false);
      if(c.name==='desktop-heritage'){
        await cards.filter({hasText:'Robert Doe'}).click();
        await page.getByLabel('FIRST NAME',{exact:true}).fill('Robin');
        await page.getByLabel('Country of birth (optional)',{exact:true}).selectOption('CA');
        await page.getByLabel('Biography',{exact:true}).fill('Synthetic family biography');
        await page.getByRole('button',{name:'SAVE MEMBER',exact:true}).click();
        assert.equal(await profile.locator('h3').textContent(),'Robin Doe');
        assert.match(await profile.innerText(),/Canada/);
        assert.equal(await profile.locator('.member-profile-biography p').textContent(),'Synthetic family biography');
        assert.equal(await profile.locator('.member-profile-connections li').count(),3);
        assert.equal(await profile.locator('.member-profile-memory').count(),0,'Edited guest identity must not inherit fixture authorship');
        const saved=await page.waitForFunction(async()=>{
          const get=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
          const db=await get(indexedDB.open('legacychain-vault'));try{
            const id='legacychain-guest-tree',record=await get(db.transaction('records').objectStore('records').get(id));if(!record)return false;
            const key=await get(db.transaction('keys').objectStore('keys').get('device'));
            const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:new TextEncoder().encode(JSON.stringify([1,id,'']))},key,record.cipher);
            return JSON.parse(new TextDecoder().decode(bytes));
          }finally{db.close();}
        });
        const tree=await saved.jsonValue();assert.equal(tree.nodes[0].n,'Robin Doe');assert.equal(tree.nodes[0].birthCountry,'CA');assert.equal(tree.nodes[0].biography,'Synthetic family biography');assert.equal(tree.links.length,8);
        assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-guest-tree')),null);
      }
      console.log('PASS '+c.name+' profile, initials, recorded links, read, sealed guard and accessible layout.');
    }finally{await browser.close()}
  }
  // A synthetic signed-in profile deliberately includes a namesake with a different ID.
  const browser=await chromium.launch();
  try{
    const context=await browser.newContext({viewport:{width:1440,height:900},locale:'en',serviceWorkers:'block',reducedMotion:'reduce'});
    const owner='20000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000002',family='10000000-0000-4000-8000-000000000001';
    const exp=Math.floor(Date.now()/1000)+3600,encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
    const session={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:owner,exp})+'.fixture',refresh_token:'fake',expires_at:exp,token_type:'bearer',user:{id:owner,email:'profile@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Same Name'}}};
    const portraitId='30000000-0000-4000-8000-000000000001',sealedId='30000000-0000-4000-8000-000000000002';
    let nodes=[{...person,id:1,userId:owner,birthCountry:'AU'},{...person,id:2,userId:other,b:1950,gen:-1},{...person,id:3,userId:undefined,n:'Unlinked Member',b:2010,gen:1}];
    let writes=0,lastWrite,revision=null;
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin)return route.fulfill({status:204});
      if(url.pathname==='/api/families')return route.fulfill({json:{families:[{role:'member',family:{id:family,name:'Profile fixture'}}]}});
      if(url.pathname==='/api/family-tree'){if(req.method()!=='GET'){writes++;lastWrite=req.postDataJSON();nodes=lastWrite.nodes;revision=new Date().toISOString();return route.fulfill({json:{ok:true,updatedAt:revision}});}return route.fulfill({json:{nodes,links:[[2,1],[1,3]],updatedAt:revision}});}
      if(url.pathname==='/api/family-messages')return route.fulfill({json:{messages:[message(portraitId,owner,{text:'Synthetic mine',photo:origin+'/legacychain-icon-192.png'}),message(sealedId,owner,{lock:2300,photo:origin+'/legacychain-icon-192.png'}),message('namesake',other),message('unconfirmed',undefined),message('sealed-other',other,{lock:2300})]}});
      if(url.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],countryCounts:{},total:0}});
      return route.continue();
    });
    await context.addInitScript(({session,origin})=>{if(location.origin!==origin)return;localStorage.setItem('sb-preview-auth-token',JSON.stringify(session));localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme','paper');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language','en');},{session,origin});
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
    const nav=page.locator('.workspace-sidebar');await nav.getByRole('button',{name:/family tree/i}).click();
    const cards=page.locator('.tree-member-card');await cards.first().waitFor();await cards.filter({hasText:'Same Name'}).filter({hasText:'1980'}).click();
    const profile=page.locator('#tree-selected-profile');await profile.locator('.member-profile-memory').first().waitFor();
    assert.equal(await profile.locator('.member-profile-memory').count(),2);
    assert.match(await profile.innerText(),/Synthetic mine/);
    assert.doesNotMatch(await profile.innerText(),/Synthetic namesake|Synthetic unconfirmed|Synthetic sealed-other/);
    assert.match(await profile.innerText(),/Australia/);
    await profile.locator('.member-profile-connections button').filter({hasText:'Unlinked Member'}).click();
    assert.equal(await profile.locator('.member-profile-memory').count(),0);
    assert.match(await profile.innerText(),/Link a member to their account/);
    assert.equal(writes,0);assert.deepEqual(errors,[]);
    await cards.filter({hasText:'Same Name'}).filter({hasText:'1980'}).click();
    const portraitSelect=page.getByLabel('Portrait from a memory',{exact:true});
    await portraitSelect.waitFor();
    assert.deepEqual(await portraitSelect.locator('option').evaluateAll(els=>els.map(el=>el.value)),['',portraitId]);
    await portraitSelect.selectOption(portraitId);
    await page.getByLabel('Biography',{exact:true}).fill('A deliberately synthetic biography.');
    await page.getByRole('button',{name:'SAVE MEMBER',exact:true}).click();
    await profile.locator('.member-profile-portrait img').waitFor();
    await page.waitForFunction(()=>document.querySelector('.member-profile-portrait img')?.naturalWidth>0);
    await page.waitForTimeout(600);
    assert.equal(writes,1);const saved=lastWrite.nodes.find(n=>n.id===1);
    assert.equal(saved.portraitMemoryId,portraitId);assert.equal(saved.biography,'A deliberately synthetic biography.');
    assert.ok(!JSON.stringify(lastWrite).includes('legacychain-icon'));
    await portraitSelect.selectOption('');
    await page.getByLabel('Biography',{exact:true}).fill('');
    await page.getByRole('button',{name:'SAVE MEMBER',exact:true}).click();
    await profile.locator('.member-profile-portrait img').waitFor({state:'hidden'});
    assert.equal(await profile.locator('.member-profile-biography').count(),0);
    await page.waitForTimeout(600);assert.equal(writes,2);assert.equal(lastWrite.nodes.find(n=>n.id===1).portraitMemoryId,undefined);
    console.log('PASS signed-in biography and selected unsealed portrait save, render, clear; no signed image URL persisted.');
    console.log('PASS authenticated synthetic namesakes, account IDs, known birth country, sealed visibility and no writes');
  }finally{await browser.close()}
}finally{await server.close();}
