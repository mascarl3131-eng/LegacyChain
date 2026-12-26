import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
const origin='http://127.0.0.1:4278', original='A letter to the future.', translated='Une lettre pour l’avenir.';
const server=await preview({preview:{host:'127.0.0.1',port:4278,strictPort:true}});
try{
 for(const c of [{name:'desktop',engine:chromium,device:{viewport:{width:1440,height:900}},supported:true},{name:'iPhone',engine:webkit,device:devices['iPhone 15'],supported:false}]){
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({...c.device,locale:'fr',serviceWorkers:'block'});
   const voice={id:'one',display_name:'Fixture',show_profile:false,country:'France',country_code:'FR',message:original,emotion:'hope',audience:'future',language:'en',reaction_count:7,created_at:'2026-06-20T00:00:00Z'};
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/humanity-messages')return r.fulfill({json:{messages:[voice,{...voice,id:'two',message:'Second letter.'}],total:2,countries:['France'],years:[2026],countryCounts:{France:2}}});
    if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});
    return r.continue();
   });
   await ctx.addInitScript(({supported,translated})=>{
    localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','fr');localStorage.setItem('legacychain-theme','paper');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');
    window.translationCalls=0;window.translationDestroy=0;
    if(supported)Object.defineProperty(window,'Translator',{configurable:true,value:{
      availability:async()=> 'available',
      create:async opts=>({translate:async(text,{signal})=>{window.translationCalls++;if(opts.sourceLanguage!=='en'||opts.targetLanguage!=='fr')throw Error('Wrong language');await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,text==='Second letter.'?700:60);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(new Error('aborted'))},{once:true});});return text==='Second letter.'?'Deuxième lettre.':translated;},destroy(){window.translationDestroy++;}})
    }});
    else Object.defineProperty(window,'Translator',{configurable:true,value:undefined});
    Object.defineProperty(window,'LanguageDetector',{configurable:true,value:undefined});
   },{supported:c.supported,translated});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);await page.getByRole('button',{name:'Essayer la démo sans compte',exact:true}).click();await page.getByRole('button',{name:/^Papier /}).first().click();
   const cards=page.locator('article');await cards.first().waitFor();const intro=page.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();
   const card=cards.first(),button=card.getByRole('button',{name:'Traduire',exact:true}),body=card.locator('.voice-body');
   assert.equal(await body.textContent(),original);assert.equal(await body.getAttribute('lang'),'en');await button.click();
   if(c.supported){
    await body.getByText(translated,{exact:true}).waitFor();assert.equal(await button.getAttribute('aria-pressed'),'true');assert.equal(await body.getAttribute('lang'),'fr');await card.getByText('Traduction automatique',{exact:true}).waitFor();
    await button.click();assert.equal(await body.textContent(),original);assert.equal(await body.getAttribute('lang'),'en');
    await button.click();assert.equal(await body.textContent(),translated);assert.equal(await page.evaluate(()=>window.translationCalls),1);
    const second=cards.nth(1);await second.getByRole('button',{name:'Traduire',exact:true}).click();await second.getByRole('button',{name:'Traduire',exact:true}).click();await page.waitForTimeout(800);assert.equal(await second.locator('.voice-body').textContent(),'Second letter.');assert.equal(await second.locator('.voice-translate').getAttribute('aria-pressed'),'false');assert.equal(await page.evaluate(()=>window.translationDestroy),2);
   }else{
    await card.getByText(/Traduction indisponible/).waitFor();assert.equal(await body.textContent(),original);assert.equal(await button.getAttribute('aria-pressed'),'false');
   }
   assert.equal(await card.locator('.voice-actions button').count(),2);assert.deepEqual(errors,[]);
   console.log('PASS',c.name,c.supported?'localized toggle, cached translation, cancellation and originals':'unsupported browser preserves original');
   await ctx.close();
  }finally{await browser.close();}
 }
}finally{await server.close()}
