import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {homedir} from 'node:os';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';

const origin='http://127.0.0.1:4257', out=process.env.LEGACYCHAIN_QA_DIR || path.join(homedir(),'LegacyChain-QA','workspace');
const server=await preview({preview:{host:'127.0.0.1',port:4257,strictPort:true}});
const cases=[
  {engine:chromium,name:'desktop-heritage',device:{viewport:{width:1440,height:900}},theme:'heritage',locale:'en-US'},
  {engine:chromium,name:'desktop-paper',device:{viewport:{width:1280,height:800}},theme:'paper',locale:'en-US'},
  {engine:webkit,name:'iphone-paper',device:devices['iPhone 15'],theme:'paper',locale:'en-US'},
  {engine:chromium,name:'pixel-heritage',device:devices['Pixel 7'],theme:'heritage',locale:'en-US'},
  {engine:chromium,name:'desktop-rtl',device:{viewport:{width:1280,height:800}},theme:'paper',locale:'ar-SA'},
];
fs.mkdirSync(out,{recursive:true});
const tabIds=['humanity','chain','tree','origins','journey','book','challenges'];
try{
 for(const c of cases){
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({...c.device,locale:c.locale,reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin)return r.abort();
     if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],countryCounts:{},total:0}});
     return r.continue();
   });
   await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},c.theme);
   const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
   await page.goto(origin);
   const rtl=c.locale==='ar-SA';
   const guest=page.getByRole('button',{name:rtl? /بدون حساب/: 'Try the demo without an account',exact:!rtl});
   await guest.click();
   await page.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
   const menu=page.getByRole('button',{name:'Menu',exact:true}), sidebar=page.locator('.workspace-sidebar'), content=page.locator('.app-scroll-region');
   await menu.waitFor();
   const desktop=c.name.startsWith('desktop');
   await sidebar.waitFor({state:desktop?'visible':'hidden'});
   await content.locator('[data-tab="humanity"]').waitFor();
   await page.locator('.humanity-heading h1').waitFor();
   await page.evaluate(()=>document.fonts.ready);
   const capture=async name => {await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.waitForTimeout(150);await page.screenshot({path:path.join(out,'workspace-'+c.name+'-'+name+'.png'),animations:'disabled',caret:'hide'})};
   await capture('intro');
   const intro=page.locator('.workspace-intro');
   await intro.waitFor();
   await intro.locator('button').first().click();
   assert.equal(await intro.count(),0);
   await capture('humanity');
   if(desktop){
     const metrics=await page.evaluate(()=>{const s=document.querySelector('.workspace-sidebar').getBoundingClientRect(),m=document.querySelector('.app-scroll-region').getBoundingClientRect();return {direction:document.documentElement.dir,left:s.left,right:s.right,mainL:m.left,mainR:m.right}});
     if(rtl)assert.ok(metrics.mainR<=metrics.left+2);else assert.ok(metrics.mainL>=metrics.right-2);
     const buttons=sidebar.locator('nav button');
     assert.equal(await buttons.count(),7);
     assert.equal(await buttons.first().getAttribute('aria-current'),'page');
     const index=[0,1,2,3,4,5,6];
     for(const i of index){
       await buttons.nth(i).click();
       await content.locator('[data-tab="'+tabIds[i]+'"]').waitFor();
       await content.locator('progress').waitFor({state:'hidden'});
       assert.equal(await buttons.nth(i).getAttribute('aria-current'),'page');
       const width=await content.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
       assert.ok(width.scroll<=width.width+2,tabIds[i]+' overflow '+JSON.stringify(width));
       if(!rtl)await capture(tabIds[i]);
     }
   }else{
     const nav=page.locator('.mobile-tab-bar');
     await nav.waitFor();
     const buttons=nav.locator('button');
     assert.equal(await buttons.first().getAttribute('aria-current'),'page');
     for(let i=0;i<5;i++){
       await buttons.nth(i).click();
       await content.locator('progress').waitFor({state:'hidden'});
       assert.equal(await buttons.nth(i).getAttribute('aria-current'),'page');
     }
     await capture('book');
   }
   await menu.click();
   const drawer=page.locator('.workspace-drawer[aria-hidden="false"]');
   await drawer.waitFor();
   const drawerItems=drawer.locator('.workspace-drawer-item');
   await drawerItems.first().click();
   await content.locator('[data-tab=humanity]').waitFor();
   await menu.click();
   await drawer.waitFor();
   await capture('drawer');
   await page.keyboard.press('Escape');
   await drawer.waitFor({state:'hidden'});
   await page.waitForFunction(()=>document.querySelector('.workspace-menu-toggle')===document.activeElement);
   assert.deepEqual(errors,[]);
   console.log('PASS',c.name,'navigation, intro, responsive content, Escape and focus');
   await ctx.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}