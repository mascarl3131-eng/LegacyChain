import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {homedir} from 'node:os';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';

// Simulate an entitlement only in this isolated local test server.
const server=await createServer({mode:'demo',plugins:[{name:'workspace-fixture',enforce:'pre',transform(code,id){
 if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,',"premium: location.search === '?workspace=paid' || premium || premiumPreview,");
}}],server:{host:'127.0.0.1',port:4258,strictPort:true,open:false}});
await server.listen();
const origin='http://127.0.0.1:4258',out=process.env.LEGACYCHAIN_QA_DIR||path.join(homedir(),'LegacyChain-QA','workspace');
fs.mkdirSync(out,{recursive:true});
try{
for(const c of [
 {engine:chromium,name:'desktop',device:{viewport:{width:1440,height:900}},theme:'heritage'},
 {engine:webkit,name:'iphone',device:devices['iPhone 15'],theme:'paper'},
 {engine:chromium,name:'pixel',device:devices['Pixel 7'],theme:'heritage'},
]){
 let browser;
 try{
  browser=await c.engine.launch();
  const ctx=await browser.newContext({...c.device,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});return r.continue()});
  await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},c.theme);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/?workspace=paid');
  await page.getByRole('button',{name:'Try the demo without an account',exact:true}).click();
  await page.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
  const menu=page.getByRole('button',{name:'Menu',exact:true}),content=page.locator('.app-scroll-region'),drawer=page.locator('.workspace-drawer');
  async function capture(name){await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(250);await page.screenshot({path:path.join(out,'workspace-'+c.name+'-'+name+'.png'),animations:'disabled'})};
  await menu.click();
  await drawer.getByRole('button',{name:/Invite Family/i}).click();
  const invite=page.locator('dialog.invite-workspace-dialog');
  await invite.waitFor();
  assert.equal(await invite.evaluate(x=>x.open),true);
  await invite.getByText(/Sign in with Google to create or join a family/).waitFor();
  await capture('invite');
  await page.keyboard.press('Escape');await invite.waitFor({state:'hidden'});
  await menu.click();await drawer.getByRole('button',{name:'Family Legacy'}).click();
  await content.getByRole('button',{name:/READ/i}).first().click();
  const reader=page.locator('dialog.immersive-reader');
  await reader.waitFor();
  assert.equal(await reader.evaluate(x=>x.open),true);
  assert.ok((await reader.locator('.reader-leaf>p').textContent()).length>10);
  assert.equal(await reader.getByRole('button',{name:'SOUND',exact:true}).getAttribute('aria-pressed'),'false');
  await capture('reader');
  await page.keyboard.press('Escape');await reader.waitFor({state:'hidden'});
  await content.getByRole('button',{name:/Family Mural/i}).click();
  const canvas=page.locator('.mural-canvas');
  await canvas.waitFor();await canvas.evaluate(el=>new Promise(resolve=>{if(el.dataset.init)return resolve();const o=new MutationObserver(()=>{if(el.dataset.init){o.disconnect();resolve()}});o.observe(el,{attributes:true})}));
  await capture('mural');
  const original=await canvas.evaluate(el=>el.toDataURL());
  const corner=await canvas.evaluate(el=>Array.from(el.getContext('2d').getImageData(0,0,1,1).data));
  if(c.theme==='paper')assert.deepEqual(corner,[255,252,245,255],'New Paper mural should use light paper');else assert.ok(corner.slice(0,3).reduce((s,v)=>s+v,0)<100,'Heritage mural remains dark');
  const swatch=page.getByRole('button',{name:c.theme==='paper'?'#835926':'#FFB347',exact:true});
  await swatch.click();
  assert.equal(await swatch.getAttribute('aria-pressed'),'true');
  const size=await swatch.boundingBox();assert.ok(size.width>=44&&size.height>=44);
  await canvas.evaluate(el=>{const r=el.getBoundingClientRect();const ev=(type,x,y)=>el.dispatchEvent(new MouseEvent(type,{clientX:r.left+x*r.width,clientY:r.top+y*r.height,bubbles:true,cancelable:true}));ev('mousedown',.2,.3);ev('mousemove',.55,.6);ev('mouseup',.55,.6)});
  const drawn=await canvas.evaluate(el=>el.toDataURL());assert.notEqual(drawn,original);
  await page.getByRole('button',{name:'Undo',exact:true}).click();await page.waitForFunction(original=>document.querySelector('.mural-canvas').toDataURL()===original,original);
  await page.getByRole('button',{name:'Redo',exact:true}).click();await page.waitForFunction(drawn=>document.querySelector('.mural-canvas').toDataURL()===drawn,drawn);
  if(c.theme==='paper'){
    await menu.click();await drawer.locator('.theme-option').filter({hasText:'Heritage'}).click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='heritage');assert.equal(await canvas.evaluate(el=>el.toDataURL()),drawn);
    await drawer.locator('.theme-option').filter({hasText:'Papier'}).click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='paper');assert.equal(await canvas.evaluate(el=>el.toDataURL()),drawn);
    await drawer.getByRole('button',{name:/^close$/i}).first().click().catch(()=>page.keyboard.press('Escape'));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',c.name,'invitation and reader modal, local canvas draw, accessible palette, undo and redo');
  await ctx.close();
 }finally{await browser?.close()}
}
}finally{await server.close();}
