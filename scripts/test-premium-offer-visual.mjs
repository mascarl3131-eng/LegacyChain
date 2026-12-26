import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
const origin='http://127.0.0.1:4256', screenshotDir=process.env.PREMIUM_OFFER_SCREENSHOTS, tag=process.argv[2]||'candidate';
if(screenshotDir)fs.mkdirSync(screenshotDir,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4256,strictPort:true}});
const cases=[{engine:chromium,name:'pixel-dark',device:devices['Pixel 7'],theme:'heritage',locale:'en-US'},{engine:webkit,name:'iphone-paper',device:devices['iPhone 15'],theme:'paper',locale:'fr-FR'},{engine:chromium,name:'desktop',device:{viewport:{width:1440,height:900}},theme:'heritage',locale:'en-US'}];
try{
 for(const c of cases){
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({...c.device,locale:c.locale,reducedMotion:'reduce',serviceWorkers:'block'});
   let externalCalls=0,checkoutCalls=0;await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.pathname.includes('checkout'))checkoutCalls++;
    if(u.origin!==origin){externalCalls++;return r.abort()}
    if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});
    return r.continue();
   });
   await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},c.theme);
   const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
   const french=c.locale==='fr-FR';
   await page.goto(origin);await page.getByRole('button',{name:french?'Essayer la démo sans compte':'Try the demo without an account',exact:true}).click();
   await page.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
   await page.getByRole('button',{name:'Menu',exact:true}).click();
   await page.locator('div[aria-hidden="false"]').getByRole('button',{name:french?'Livre de vie':'Book of Life'}).click();
   const unlock=page.locator('.app-scroll-region').getByRole('button',{name:/UNLOCK PREMIUM|DÉBLOQUER PREMIUM/i});
   await unlock.click();
   const offer=page.locator('dialog[aria-labelledby="upgrade-title"]');
   await offer.waitFor();
   assert.equal((await offer.locator('bdi').textContent()).replace(/\s/g,''), french?'9,99€':'€9.99');
   assert.equal(await offer.locator('a[href="/legal/terms.html"]').count(),1);
   assert.equal(await offer.locator('a[href="/legal/refund.html"]').count(),1);
   assert.equal(await offer.locator('button').count(),2); // close and Google; no guest checkout
   assert.equal(checkoutCalls,0);
   assert.equal(await offer.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
   if(screenshotDir)await page.screenshot({path:path.join(screenshotDir,'offer-'+tag+'-'+c.name+'.png'),animations:'disabled'});
   if(tag!=='baseline'){
    const card=offer.locator('.premium-offer-card');
    await card.waitFor();
    const cta=offer.getByRole('button',{name:french?'Continuer avec Google':'Continue with Google',exact:true});
    const box=await cta.boundingBox();assert.ok(box.height>=44&&box.width>=44);
    const metrics=await offer.evaluate(el=>{
     const l=x=>x.match(/[0-9.]+/g).slice(0,3).reduce((sum,v,i)=>{const n=Number(v)/255;return sum+(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]},0);
     const card=el.querySelector('.premium-offer-card'), bg=getComputedStyle(card).backgroundColor;
     const items=[el.querySelector('#upgrade-title'),el.querySelector('bdi'),el.querySelector('.premium-offer-features li'),el.querySelector('.premium-offer-links a')];
     return {contrast:items.map(item=>{const fg=getComputedStyle(item).color;return (Math.max(l(fg),l(bg))+.05)/(Math.min(l(fg),l(bg))+.05)}),width:card.clientWidth,scroll:card.scrollWidth};
    });
    for(const ratio of metrics.contrast)assert.ok(ratio>=4.5,c.name+' contrast '+ratio);
    assert.ok(metrics.scroll<=metrics.width+1);
    console.log(JSON.stringify({case:c.name,price:french?'9.99 EUR FR':'9.99 EUR EN',contrast:metrics.contrast.map(r=>+r.toFixed(2))}));
   }
   await page.keyboard.press('Escape');await offer.waitFor({state:'hidden'});
   await unlock.click();await offer.waitFor();await offer.getByRole('button',{name:french?'FERMER':'CLOSE',exact:true}).click();await offer.waitFor({state:'hidden'});
   assert.equal(checkoutCalls,0);assert.deepEqual(errors,[]);
   console.log('PASS',c.name,'offer, price, terms, no guest payment, close controls');
   await ctx.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}
