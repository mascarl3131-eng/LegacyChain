import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
const origin='http://127.0.0.1:4247';
const server=await preview({preview:{host:'127.0.0.1',port:4247,strictPort:true},plugins:[{name:'fixture-only',configurePreviewServer(s){s.middlewares.use('/api',(_,r)=>{r.setHeader('Content-Type','application/json');r.end('{}')})}}]});
try {
 for(const [engine,device,locale] of [[chromium,'Pixel 7','en-AU'],[webkit,'iPhone 15','fr-FR']]){
  const browser=await engine.launch();
  try{
   const context=await browser.newContext({...devices[device],locale,reducedMotion:'no-preference',serviceWorkers:'block'});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await page.goto(origin,{waitUntil:'domcontentloaded'});
   const welcome=page.locator('.welcome-heritage');
   const language=welcome.getByRole('combobox');
   await language.waitFor();await language.focus();
   await page.waitForTimeout(1700);
   assert.equal(await welcome.isVisible(),true,'Language interaction pauses timed welcome');
   const heading=welcome.getByRole('heading',{level:1});
   assert.ok((await heading.textContent()).trim().length>0);
   if(process.env.WELCOME_SCREENSHOTS){mkdirSync(process.env.WELCOME_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.WELCOME_SCREENSHOTS,'welcome-'+device.replaceAll(' ','-')+'.png')});}
   const size=await language.boundingBox();assert.ok(size.height>=44);
   await language.selectOption('ar');
   await page.waitForFunction(()=>document.documentElement.dir==='rtl');
   assert.equal(await welcome.getAttribute('dir'),'rtl');
   await language.selectOption('fr');
   await page.waitForFunction(()=>document.documentElement.lang==='fr');
   assert.equal(await welcome.getAttribute('dir'),'ltr');
   await welcome.getByRole('button',{name:'Continuer',exact:true}).click();
   await page.locator('.landing-page').waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-onboarding')),'1');
   assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-language')),'fr');
   await page.reload();await page.locator('.landing-page').waitFor();
   assert.equal(await welcome.count(),0);
   assert.deepEqual(errors,[]);
   await context.close();
   const reduced=await browser.newContext({...devices[device],reducedMotion:'reduce',serviceWorkers:'block'});
   const reducedPage=await reduced.newPage();
   await reducedPage.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await reducedPage.goto(origin);
   await reducedPage.waitForFunction(()=>localStorage.getItem('legacychain-onboarding')==='1',{}, {timeout:8000});
   await reducedPage.locator('.landing-page').waitFor({timeout:8000});
   assert.equal(await reducedPage.locator('.welcome-heritage').count(),0);
   await reduced.close();
   console.log('PASS',device,'keyboard language selection, pause, RTL, persisted language, skip/continue and reduced motion');
  }finally{await browser.close()}
 }
}finally{await server.close()}
