import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {mkdirSync} from 'node:fs';
const origin='http://127.0.0.1:4277',out=join(process.env.LEGACYCHAIN_QA_DIR || join(homedir(),'LegacyChain-QA'),'humanity-actions');mkdirSync(out,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4277,strictPort:true}});
try{
 for(const c of [{engine:chromium,name:'desktop-heritage',theme:'heritage',viewport:{width:1440,height:900},lang:'en'},{engine:webkit,name:'iphone-paper',theme:'paper',...devices['iPhone 15'],lang:'fr'}]){
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({viewport:c.viewport,deviceScaleFactor:c.deviceScaleFactor,isMobile:c.isMobile,hasTouch:c.hasTouch,userAgent:c.userAgent,locale:c.lang,reducedMotion:c.lang==='fr'?'reduce':'no-preference',serviceWorkers:'block'});
   let liked=false,requests=0,fail=false,reports=0;let viewer='';
   const voice={id:'fixture',display_name:'Fixture',show_profile:false,country:'France',country_code:'FR',message:'A letter to the future, created for a visual test.',emotion:'hope',audience:'future',language:c.lang,reaction_count:7,created_at:'2026-06-20T00:00:00Z'};
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/humanity-messages'){
      viewer=r.request().headers()['x-legacychain-visitor-id'];assert.ok(viewer);
      return r.fulfill({json:{messages:[{...voice,viewer_liked:liked,reaction_count:7+Number(liked)}],total:1,countries:['France'],years:[2026],countryCounts:{France:1}}});
    }
    if(u.pathname==='/api/humanity-reactions'){
      requests++;const p=r.request().postDataJSON();assert.equal(p.reaction,'love');assert.equal(p.visitorId,viewer);assert.equal(typeof p.active,'boolean');
      if(fail)return r.fulfill({status:500,json:{error:'fixture'}});
      liked=p.active;return r.fulfill({json:{active:liked,count:7+Number(liked)}});
    }
    if(u.pathname==='/api/humanity-reports'){reports++;assert.equal(r.request().postDataJSON().reason,'Fixture report');return r.fulfill({json:{ok:true}});}
    if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});
    return r.continue();
   });
   await ctx.addInitScript(({theme,lang})=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language',lang);localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},{theme:c.theme,lang:c.lang});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept('Fixture report'));
   const enter=async()=>{await page.goto(origin);await page.getByRole('button',{name:/Try the demo without an account|Essayer la démo sans compte/i}).click();await page.getByRole('button',{name:c.theme==='paper'?/^Papier |^Paper /:/^Heritage |^Héritage /}).first().click();await page.locator('.voice-actions').waitFor();const intro=page.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();};
   await enter();
   const article=page.locator('article').first(),like=article.locator('.voice-like'),report=article.locator('.voice-report'),count=like.locator('.voice-like-count');
   assert.equal(await article.locator('.voice-actions button,.voice-actions a').count(),2);
   assert.equal(await article.locator('.voice-translate').count(),1);
   assert.equal(await article.locator('.voice-author').textContent(),'France');
   assert.equal(await page.getByText(voice.message,{exact:true}).count(),1,'No duplicate featured publication');
   assert.equal(await like.getAttribute('aria-pressed'),'false');assert.equal(await count.textContent(),'7');
   await like.scrollIntoViewIfNeeded();let box=await like.boundingBox();assert.ok(box.height>=44);box=await report.boundingBox();assert.ok(box.height>=44);
   await article.screenshot({path:join(out,c.name+'-before.png'),animations:'disabled'});
   await like.click();
   if(c.lang==='en')assert.equal(await like.locator('svg').evaluate(e=>getComputedStyle(e).animationName),'voice-heart-pop');
   await page.waitForFunction(()=>document.querySelector('.voice-like')?.getAttribute('aria-disabled')==='false'&&document.querySelector('.voice-like')?.getAttribute('aria-pressed')==='true');
   assert.equal(await count.textContent(),'8');assert.equal(requests,1);
   if(c.lang==='fr'){
     assert.equal(await like.locator('svg').evaluate(e=>getComputedStyle(e).animationName),'none');
     assert.equal(await like.locator('.voice-heart').evaluate(e=>getComputedStyle(e,'::before').content),'none');
     assert.equal(await like.locator('svg').evaluate(e=>getComputedStyle(e).color),'rgb(172, 49, 89)');
   }
   await article.screenshot({path:join(out,c.name+'-liked.png'),animations:'disabled'});
   if(process.env.LEGACYCHAIN_AXE_PATH){await page.addScriptTag({path:process.env.LEGACYCHAIN_AXE_PATH});const v=await article.evaluate(async el=>(await window.axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(x=>x.id));assert.deepEqual(v,[]);}
   await enter();assert.equal(await like.getAttribute('aria-pressed'),'true');assert.equal(await count.textContent(),'8');
   await like.click();await page.waitForFunction(()=>document.querySelector('.voice-like')?.getAttribute('aria-disabled')==='false'&&document.querySelector('.voice-like')?.getAttribute('aria-pressed')==='false');assert.equal(await count.textContent(),'7');
   fail=true;await like.click();await page.waitForFunction(()=>document.querySelector('.voice-like')?.getAttribute('aria-disabled')==='false'&&document.querySelector('.voice-like')?.getAttribute('aria-pressed')==='false');assert.equal(await count.textContent(),'7');
   await report.click();await page.waitForTimeout(200);assert.equal(reports,1);
   assert.deepEqual(errors,[]);console.log('PASS',c.name,'two actions, likes reload, unlike, rollback, reporting and tap targets');
   await ctx.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}
