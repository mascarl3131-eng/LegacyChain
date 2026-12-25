import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit,devices} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
process.env.VITE_SUPABASE_URL='https://fixture.invalid';process.env.VITE_SUPABASE_ANON_KEY='local-fixture-not-a-real-key';
const origin='http://127.0.0.1:4272';
const out=join(homedir(),'LegacyChain-QA','atlas');mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4272,strictPort:true},plugins:[{name:'atlas-local-premium-test',enforce:'pre',transform(code,id){if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,');}}]});
await server.listen();
try{
 const {buildAtlas,countryCode,parseAtlasJourney,parseAtlasPeers,journeyRoutes,availableAtlasMessages}=await server.ssrLoadModule('/src/lib/atlas.ts');
 assert.equal(countryCode('Sénégal'),'SN');assert.equal(countryCode('Japan'),'JP');assert.equal(countryCode('West Africa'),null);assert.equal(countryCode('Paris'),null);
 const origins=[{c:'France',p:40},{c:'West Africa',p:60}];
 const journey=parseAtlasJourney({items:[{id:'a',section:'cities',title:'Paris',place:'France',from:'1980',to:'1990'},{id:'b',section:'cities',title:'Tokyo',place:'Japan',from:'1995',to:'2000'},{id:'c',section:'cities',title:'Sydney',place:'Sydney',from:'2001',to:'2004'},{id:'d',section:'jobs',title:'Australia',place:'Australia'}]});
 assert.deepEqual(journey.map(x=>x.country),['FR','JP']);
 assert.deepEqual(journeyRoutes(journey,1994),[]);assert.deepEqual(journeyRoutes(journey,2000),[{from:'FR',to:'JP',start:1990,end:1995}]);assert.deepEqual(journeyRoutes([{...journey[0],to:'1999'},journey[1]]),[]);
 const peers=parseAtlasPeers({bridges:[{id:'1',state:'connected',peerLabel:'Shared',peerCountry:'AU'},{id:'2',state:'pending',peerLabel:'Hidden',peerCountry:'FR'},{id:'3',state:'connected',peerLabel:'Unknown',peerCountry:null}]});
 assert.deepEqual(peers,[{id:'1',label:'Shared',country:'AU'}]);
 const atlas=buildAtlas('fr',origins,[{id:1,n:'Fixture',b:1960,gen:0,x:0,y:0,birthCountry:'CA'}],journey,peers,[]);
 assert.deepEqual(atlas.unmatched,[origins[1]]);assert.equal(atlas.countries.find(x=>x.code==='AU').origins.length,0);assert.equal(atlas.countries.find(x=>x.code==='CA').people.length,1);
 assert.deepEqual(availableAtlasMessages([{id:'sealed',type:'standard',lock:2100},{id:'capsule',type:'capsule',lock:null},{id:'open',type:'standard',lock:null}],true,2026).map(x=>x.id),['open']);assert.deepEqual(availableAtlasMessages([{id:'open',type:'standard',lock:null}],false,2026),[]);
 console.log('Atlas model: strict country matching, sources separated, no inference, year and overlap checks passed.');
 for(const spec of [{engine:chromium,lang:'en',theme:'heritage',viewport:{width:1440,height:900},nav:'.workspace-sidebar'},{engine:webkit,lang:'fr',theme:'paper',...devices['iPhone 15'],nav:'.mobile-tab-bar'}]){
  const browser=await spec.engine.launch();
  try{
   const context=await browser.newContext({viewport:spec.viewport,deviceScaleFactor:spec.deviceScaleFactor,isMobile:spec.isMobile,hasTouch:spec.hasTouch,userAgent:spec.userAgent,locale:spec.lang==='fr'?'fr-FR':'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{families:[],messages:[],countries:[],years:[],countryCounts:{},total:0}});return r.continue();});
   await context.addInitScript(({lang,theme})=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language',lang);},{lang:spec.lang,theme:spec.theme});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(10000);
   const d=JSON.parse(readFileSync('src/lib/locales/'+spec.lang+'.json','utf8'));if(spec.lang==='en')Object.assign(d,JSON.parse(readFileSync('src/lib/connectEnglish.json','utf8')));
   const enter=async()=>{await page.goto(origin);await page.getByRole('button',{name:d.guestLogin,exact:true}).click();await page.getByRole('button',{name:spec.theme==='paper'?/^Paper|^Papier/:/^Heritage|^Héritage/}).first().click();const intro=page.locator('.workspace-intro');if(await intro.isVisible())await intro.locator('button').first().click();};
   const nav=async(name)=>{await page.locator(spec.nav).getByRole('button',{name,exact:true}).click();};
   const map=async()=>{await nav(d.navOrigins);await page.getByRole('button',{name:d.dnaMapTitle,exact:true}).click();await page.locator('.atlas-panel').waitFor();};
   await enter();await map();
   await page.locator('[data-atlas-marker="FR"]').click();await page.locator('.atlas-detail-tabs').getByRole('button',{name:new RegExp(d.atlasPeople)}).click();await page.locator('.atlas-detail').getByText('Robert Doe',{exact:true}).waitFor();
   await page.getByRole('button',{name:d.atlasRouteMode,exact:true}).click();await page.getByText(d.atlasRouteNote,{exact:true}).waitFor();
   await page.screenshot({path:join(out,spec.lang+'-demo.png'),animations:'disabled'});
   const overflow=await page.locator('.atlas-panel').evaluate(e=>e.scrollWidth>e.clientWidth+2);assert.equal(overflow,false);
   await page.getByRole('button',{name:d.atlasAdd,exact:true}).click();const form=page.locator('.atlas-entry-form');await form.getByLabel(d.countryPlaceholder,{exact:true}).selectOption('JP');
   await form.getByLabel(d.atlasArchive,{exact:true}).selectOption('document');await form.getByLabel(d.atlasTitleField,{exact:true}).fill('Synthetic archive reference');await form.getByLabel(d.atlasYear,{exact:true}).fill('1998');await form.getByLabel(d.atlasNote,{exact:true}).fill('Synthetic source note');await form.getByRole('button',{name:d.saveMessage,exact:true}).click();
   await page.locator('[data-atlas-marker="JP"]').waitFor();await page.locator('.atlas-detail').getByText('Synthetic archive reference',{exact:true}).waitFor();
   assert.equal(await page.getByText(d.atlasDemo,{exact:true}).count(),0);
   await page.getByRole('button',{name:d.atlasArchive,exact:true}).first().click();assert.equal(await page.locator('[data-atlas-marker]').count(),1);
   await page.screenshot({path:join(out,spec.lang+'-archive.png'),animations:'disabled'});
   // The device vault survives reload without putting record content into localStorage.
   assert.equal(await page.evaluate(()=>Object.values(localStorage).some(x=>x.includes('Synthetic archive reference'))),false);
   await nav(d.navTree);await page.getByRole('button',{name:d.addMember.replace('+ ',''),exact:true}).click();
   await page.getByLabel(d.firstName,{exact:true}).fill('Fixture');await page.getByLabel(d.lastName,{exact:true}).fill('Ancestor');await page.getByLabel(d.birthYear,{exact:true}).fill('1967');await page.getByLabel(d.atlasBirthCountry,{exact:true}).selectOption('CA');
   await page.getByRole('button',{name:d.addToTree,exact:true}).click();await page.getByRole('button',{name:/Fixture Ancestor/}).waitFor();
   await map();await page.locator('[data-atlas-marker="CA"]').waitFor();await page.locator('[data-atlas-marker="CA"]').click();await page.locator('.atlas-detail').getByText('Fixture Ancestor',{exact:true}).waitFor();
   // Guest note remains in encrypted storage after remount.
   await page.locator('[data-atlas-marker="JP"]').click();await page.locator('.atlas-detail').getByText('Synthetic archive reference',{exact:true}).waitFor();
   await page.locator('.atlas-detail').getByRole('button',{name:d.delete,exact:true}).click();await page.locator('[data-atlas-marker="JP"]').waitFor({state:'detached'});
   assert.equal(await page.getByText('Synthetic archive reference',{exact:true}).count(),0);
   await page.locator('[data-atlas-marker="CA"]').click();await page.locator('.atlas-detail-tabs').getByRole('button',{name:new RegExp(d.atlasJourney)}).click();await page.getByRole('button',{name:d.atlasOpenJourney,exact:true}).click();
   for(const [i,city,country,start,end] of [[0,'Lyon','France','1990','1994'],[1,'Montreal','Canada','2000','2005']]){await page.getByRole('button',{name:d.addCity,exact:true}).click();const row=page.locator('fieldset article').nth(i);await row.getByLabel(d.city,{exact:true}).fill(city);await row.getByLabel(d.countryLabel,{exact:true}).fill(country);await row.getByLabel(d.dateFrom,{exact:true}).fill(start);await row.getByLabel(d.dateTo,{exact:true}).fill(end);}
   await map();await page.locator('[data-atlas-marker="FR"]').click();await page.locator('.atlas-detail-tabs').getByRole('button',{name:new RegExp(d.atlasJourney)}).click();await page.locator('.atlas-detail').getByText('Lyon',{exact:true}).waitFor();await page.getByRole('button',{name:d.atlasRouteMode,exact:true}).click();await page.locator('[data-atlas-route="FR-CA"]').waitFor();
   const slider=page.locator('.atlas-route input[type=range]');await slider.evaluate(el=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'1995');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});await page.locator('[data-atlas-route="FR-CA"]').waitFor({state:'detached'});await slider.evaluate(el=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'2005');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});await page.locator('[data-atlas-route="FR-CA"]').waitFor();
   await page.getByRole('button',{name:d.atlasAdd,exact:true}).click();const photoForm=page.locator('.atlas-entry-form');await photoForm.getByLabel(d.countryPlaceholder,{exact:true}).selectOption('JP');await photoForm.getByLabel(d.atlasArchive,{exact:true}).selectOption('photo');await photoForm.getByLabel(d.atlasTitleField,{exact:true}).fill('Synthetic photo');const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=60;const x=c.getContext('2d');x.fillStyle='#ddbe77';x.fillRect(0,0,80,60);return c.toDataURL('image/png').split(',')[1]});await photoForm.locator('input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await photoForm.locator('img').waitFor();await photoForm.getByRole('button',{name:d.saveMessage,exact:true}).click();await page.locator('.atlas-detail').getByText('Synthetic photo',{exact:true}).waitFor();await page.locator('.atlas-detail img').waitFor();
   await nav(d.navTree);await map();await page.locator('[data-atlas-marker="JP"]').click();await page.locator('.atlas-detail-tabs').getByRole('button',{name:new RegExp(d.atlasArchive)}).click();await page.locator('.atlas-detail img').waitFor();await page.locator('.atlas-detail').getByRole('button',{name:d.delete,exact:true}).click();await page.locator('[data-atlas-marker="JP"]').waitFor({state:'detached'});
   assert.deepEqual(errors,[]);console.log('Atlas',spec.lang,'desktop/mobile: demonstration, geographic points, filtering, encrypted notes, tree country, actual journey, year slider, encrypted photo, deletion passed.');
   await context.close();
  }finally{await browser.close();}
 }
}finally{await server.close();}
