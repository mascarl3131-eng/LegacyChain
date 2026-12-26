import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const mode=process.argv.includes('--baseline')?'baseline':'candidate';
const out=path.join(process.env.USERPROFILE,'LegacyChain-QA','capsule-landing',mode);
await mkdir(out,{recursive:true});
process.env.VITE_SUPABASE_URL='https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY='local-fixture-not-a-real-key';
const origin='http://127.0.0.1:4287';
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4287,strictPort:true}});
await server.listen();
try {
 const cases=[
  {name:'desktop-heritage',engine:chromium,theme:'heritage',locale:'en-AU',device:{viewport:{width:1440,height:900}}},
  {name:'desktop-paper',engine:chromium,theme:'paper',locale:'fr-FR',device:{viewport:{width:1440,height:900}}},
  {name:'iphone-heritage',engine:webkit,theme:'heritage',locale:'fr-FR',device:devices['iPhone 15']},
  {name:'iphone-paper',engine:webkit,theme:'paper',locale:'en-AU',device:devices['iPhone 15']},
 ];
 for(const c of cases){
  const browser=await c.engine.launch();
  try{
   const page=await browser.newPage({...c.device,locale:c.locale,serviceWorkers:'block'});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();if(u.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],total:0,countries:[],years:[],countryCounts:{}}});return route.continue();});
   await page.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},c.theme);
   await page.goto(origin);
   await page.locator('.landing-page .prologue h1').waitFor();
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:path.join(out,c.name+'.png')});
   if(mode==='candidate'){
    assert.ok(await page.locator('.landing-page .capsule-preview').isVisible());
    const hero=page.locator('.prologue');
    const guest=hero.getByRole('button',{name:/Try the demo without an account|Essayer la démo sans compte/i});
    assert.ok(await guest.isVisible());
    const guestBox=await guest.boundingBox(); assert.ok(guestBox&&guestBox.y+guestBox.height<=await page.evaluate(()=>innerHeight),'guest access should be visible above fold');
    const panel=page.locator('.capsule-preview');
    const sample=panel.getByRole('button');
    const seal=panel.locator('.envelope-seal');
    assert.equal(await seal.locator('svg.lucide-lock-keyhole-open').count(),1);
    assert.equal(await seal.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(167, 52, 57)');
    await sample.click();
    assert.equal(await panel.getAttribute('data-sealed'),'true');
    assert.equal(await seal.locator('svg.lucide-lock-keyhole').count(),1);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.envelope-seal')).backgroundColor==='rgb(35, 115, 78)');
    await panel.screenshot({path:path.join(out,c.name+'-capsule-sealed.png')});
    await sample.click();
    assert.equal(await panel.getAttribute('data-sealed'),'false');
    assert.equal(await seal.locator('svg.lucide-lock-keyhole-open').count(),1);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.envelope-seal')).backgroundColor==='rgb(167, 52, 57)');
    assert.equal(await page.locator('.landing-page').evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    await panel.screenshot({path:path.join(out,c.name+'-capsule.png')});
    await page.locator('.features').screenshot({path:path.join(out,c.name+'-features.png')});
    await guest.click();
    await page.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
    await page.locator('.app-content-frame[data-tab="humanity"]').waitFor();
    assert.deepEqual(errors,[]);
   }
   console.log('PASS',mode,c.name);
  }finally{await browser.close()}
 }
}finally{await server.close()}
