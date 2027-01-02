import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import {createServer} from 'vite';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {readFileSync,mkdirSync} from 'node:fs';

const origin='http://127.0.0.1:4293';
const out=join(homedir(),'LegacyChain-QA','capsule-compose');mkdirSync(out,{recursive:true});
process.env.VITE_SUPABASE_URL='https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY='local-fixture';
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-capsule-compose',server:{host:'127.0.0.1',port:4293,strictPort:true}});
await server.listen();
try{
 for(const test of [
  {engine:chromium,device:{viewport:{width:1440,height:900}},theme:'heritage',lang:'en',name:'desktop-heritage'},
  {engine:webkit,device:devices['iPhone 15'],theme:'paper',lang:'fr',name:'iphone-paper'},
  {engine:chromium,device:devices['Pixel 7'],theme:'heritage',lang:'ar',name:'pixel-arabic'},
 ]){
  const d=JSON.parse(readFileSync('src/lib/locales/'+test.lang+'.json','utf8'));
  const browser=await test.engine.launch();
  try{
   const context=await browser.newContext({...test.device,locale:test.lang,timezoneId:'Australia/Melbourne',serviceWorkers:'block',reducedMotion:'reduce'});
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],families:[],countries:[],years:[],countryCounts:{},total:0}});return r.continue();});
   await context.addInitScript(({theme,lang})=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language',lang);},{theme:test.theme,lang:test.lang});
   const page=await context.newPage();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-12-31T14:30:00Z'));
   await page.goto(origin);await page.getByRole('button',{name:d.guestLogin,exact:true}).click();
   await page.getByRole('button',{name:test.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
   const intro=page.locator('.workspace-intro');if(await intro.isVisible())await intro.locator('button').first().click();
   await page.locator('.workspace-menu-button').first().click().catch(()=>page.getByRole('button',{name:d.menu||'Menu',exact:true}).click());
   await page.locator('.workspace-drawer').getByRole('button',{name:d.navFamilyLegacy,exact:true}).click();
   const composer=page.locator('#family-compose');
   const year=composer.getByLabel(d.chooseExactYear,{exact:true});
   await page.locator('.family-album-create-actions').getByRole('button',{name:d.capsuleCreate,exact:true}).click();
   assert.equal(await composer.getByLabel(d.msgType,{exact:true}).inputValue(),'capsule');
   assert.equal(await composer.locator('.capsule-cover').getAttribute('data-draft'),'true');
   assert.equal(await composer.locator('.capsule-cover').getAttribute('data-sealed'),'false');
   await composer.getByText(d.capsuleDraftNotice,{exact:true}).waitFor();
   assert.equal(await composer.getByRole('button',{name:d.noTimeLock,exact:true}).count(),0);
   assert.equal(await year.getAttribute('aria-required'),'true');
   assert.equal(await year.locator('option').nth(1).getAttribute('value'),'2027','UTC year not local calendar year');
   const field = composer.getByLabel(d.yourMsg,{exact:true});
   if (['fr','en'].includes(test.lang)) {
     const ideas = composer.locator('details').filter({hasText:/première phrase|first line/});
     await ideas.locator('summary').click();
     const first = ideas.getByRole('button').first();
     const stem = await first.innerText();
     await first.click();
     assert.equal((await field.inputValue()).trim(),stem.trim());
     assert.equal(await ideas.count(),0);
   }
   await field.fill('Synthetic future capsule.');
   await page.locator('.family-album-create-actions').getByRole('button',{name:d.sealMsg,exact:true}).click();
   assert.equal(await composer.getByLabel(d.msgType,{exact:true}).inputValue(),'capsule');
   assert.equal(await field.inputValue(),'Synthetic future capsule.');
   await composer.getByRole('button',{name:d.sealBtn,exact:true}).click();
   await composer.locator('.unlock-date-note').getByText(d.capsuleChooseYear,{exact:true}).waitFor();
   assert.equal(await page.locator('.family-memory-card').count(),4);
   const media=composer.locator('#capsule-media-options'),toggle=composer.locator('.capsule-media-toggle');
   assert.equal(await media.isVisible(),false);await toggle.click();assert.equal(await media.isVisible(),true);await toggle.click();assert.equal(await media.isVisible(),false);
   await year.selectOption('2050');
   await composer.getByLabel(d.capName,{exact:true}).fill('Future family');
   assert.equal(await composer.locator('.unlock-date-note').getAttribute('data-selected'),'true');
   await composer.scrollIntoViewIfNeeded();await composer.locator('.family-compose-heading').scrollIntoViewIfNeeded();
   await page.evaluate(()=>document.fonts.ready);
   await composer.screenshot({path:join(out,test.name+'-after.png'),animations:'disabled'});
   assert.ok(await composer.evaluate(el=>el.scrollWidth<=el.clientWidth+2));
   assert.ok(await page.locator('.app-scroll-region').evaluate(el=>el.scrollWidth<=el.clientWidth+3));
   await composer.getByRole('button',{name:d.sealBtn,exact:true}).click();
   const capsule=page.locator('.family-memory-card[data-memory-kind=capsule]').filter({has:page.getByText(new Intl.DateTimeFormat(test.lang,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date('2050-01-01T00:00:00Z')),{exact:true})}).first();
   await capsule.waitFor();assert.equal(await capsule.getByText('Synthetic future capsule.',{exact:true}).count(),0);
   await capsule.locator('.family-memory-read').click();
   const dialog=page.getByRole('dialog');await dialog.waitFor();await dialog.getByText(/Future family/).waitFor();await dialog.getByText(/Synthetic future capsule/).waitFor();
   await dialog.getByRole('button',{name:d.close,exact:true}).click();
   await composer.getByLabel(d.msgType,{exact:true}).selectOption('standard');
   await composer.getByRole('button',{name:d.noTimeLock,exact:true}).waitFor();
   assert.equal(await media.isVisible(),true);
   assert.deepEqual(errors,[]);
   console.log('PASS',test.name,'required UTC opening year, correct draft state, optional media, sealed reader, title preserved');
   await context.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}
