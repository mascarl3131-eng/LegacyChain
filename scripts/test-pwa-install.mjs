import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
const origin='http://127.0.0.1:4392',out=join(homedir(),'LegacyChain-QA','pwa-install');
mkdirSync(out,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4392,strictPort:true}});
const dict=lang=>JSON.parse(readFileSync('src/lib/locales/'+lang+'.json','utf8'));
const errors=[],requests=[];
async function setup(engine,config={}){
  const browser=await engine.launch();
  const ctx=await browser.newContext({...config.device,locale:config.lang||'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
  const p=await ctx.newPage();p.setDefaultTimeout(15000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>requests.push(r.url()));
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});return r.continue()});
  await ctx.addInitScript(cfg=>{
    localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language',cfg.lang);
    localStorage.setItem('legacychain-theme',cfg.theme);localStorage.setItem('legacychain-theme-confirmed','1');
    localStorage.setItem('legacychain-install-dismissed','1');
    // Deterministically exercise both unsupported and one-use event paths.
    window.addEventListener('beforeinstallprompt',e=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation();}},true);
    if(cfg.platform==='ipad'){
      Object.defineProperty(navigator,'userAgent',{get:()=> 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15'});
      Object.defineProperty(navigator,'platform',{get:()=> 'MacIntel'});
      Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});
    }
    if(cfg.standalone)Object.defineProperty(navigator,'standalone',{get:()=>true});
  },{theme:config.theme||'heritage',lang:config.lang||'en',platform:config.platform,standalone:config.standalone});
  await p.goto(origin);
  return {browser,ctx,p,d:dict(config.lang||'en')};
}
async function verifyDialog(p,d,expected,name){
  const dialog=p.locator('dialog.install-help-dialog');await dialog.waitFor();
  assert.equal(await dialog.getByText(expected,{exact:true}).count(),1);
  assert.equal(await dialog.getByText(d.installNoStore,{exact:true}).count(),1);
  const dimensions=await dialog.evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,w:innerWidth,h:innerHeight,scroll:e.scrollWidth,client:e.clientWidth};});
  assert.ok(dimensions.x>=0&&dimensions.y>=0&&dimensions.right<=dimensions.w+1&&dimensions.bottom<=dimensions.h+1&&dimensions.scroll<=dimensions.client+2,JSON.stringify(dimensions));
  const axe=process.env.LEGACYCHAIN_AXE_PATH;
  if(axe&&existsSync(axe)){
    if(!await p.evaluate(()=>!!window.axe))await p.addScriptTag({path:axe});
    assert.deepEqual(await dialog.evaluate(async e=>(await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))),[]);
  }
  await dialog.screenshot({path:join(out,name+'.png'),animations:'disabled'});
  await dialog.getByRole('button',{name:d.installDone,exact:true}).click();await dialog.waitFor({state:'hidden'});
}
async function simulate(p,outcome,throws=false){
  await p.evaluate(({outcome,throws})=>{
    const event=new Event('beforeinstallprompt',{cancelable:true});
    window.promptCalls=window.promptCalls||0;
    Object.defineProperty(event,'prompt',{value:async()=>{window.promptCalls++;if(throws)throw new Error('unsupported');}});
    Object.defineProperty(event,'userChoice',{value:Promise.resolve({outcome})});
    window.dispatchEvent(event);
  },{outcome,throws});
}
try{
  for(const c of [
    {name:'windows-heritage',engine:chromium,device:{viewport:{width:1440,height:900},userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'},lang:'fr',theme:'heritage',copy:'installDesktopHelp'},
    {name:'android-paper',engine:chromium,device:devices['Pixel 7'],lang:'fr',theme:'paper',copy:'installAndroidHelp'},
    {name:'iphone-paper',engine:webkit,device:devices['iPhone 15'],lang:'en',theme:'paper',copy:'installIosHelp'},
    {name:'ipad-desktop-ar',engine:webkit,device:{viewport:{width:832,height:1112},hasTouch:true},platform:'ipad',lang:'ar',theme:'paper',copy:'installIosHelp'},
    {name:'mac-safari',engine:webkit,device:{viewport:{width:1280,height:800},userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.3 Safari/605.1.15'},lang:'en',theme:'heritage',copy:'installMacHelp'},
  ]){
    const {browser,p,d}=await setup(c.engine,c);
    try{
      const landing=p.locator('.get-app-landing .get-app-button');
      await landing.click();await verifyDialog(p,d,d[c.copy],c.name);
      await p.waitForFunction(()=>document.activeElement?.classList.contains('get-app-button'));
      assert.equal(new URL(p.url()).origin,origin);
      assert.equal(await p.locator('meta[name="theme-color"]').getAttribute('content'),c.theme==='paper'?'#F1F0E9':'#091424');
      if(c.name==='windows-heritage'){
        await p.getByRole('button',{name:d.guestLogin,exact:true}).click();
        await p.getByRole('button',{name:/^Heritage |^Héritage /}).first().click();
        await p.getByRole('button',{name:'Menu',exact:true}).click();
        await p.locator('.workspace-drawer .get-app-button').click();
        await verifyDialog(p,d,d[c.copy],c.name+'-menu');
        await p.waitForFunction(()=>document.activeElement?.classList.contains('workspace-menu-toggle'));
      }
      console.log('PASS',c.name,'manual installation instructions, focus, responsive dialog, theme-color');
    }finally{await browser.close();}
  }
  for(const cfg of [{outcome:'dismissed'},{outcome:'accepted'},{outcome:'dismissed',throws:true}]){
    const {browser,p,d}=await setup(chromium,{device:devices['Pixel 7'],lang:'en',theme:'paper'});
    try{
      await simulate(p,cfg.outcome,cfg.throws);
      const button=p.locator('.get-app-landing .get-app-button');await button.click();
      await p.waitForFunction(()=>window.promptCalls===1);
      if(cfg.outcome==='accepted'){
        await button.waitFor({state:'hidden'});
      }else{
        if(!cfg.throws)await button.click();
        await verifyDialog(p,d,d.installAndroidHelp,cfg.throws?'prompt-rejected':'prompt-dismissed');
        assert.equal(await p.evaluate(()=>window.promptCalls),1,'One browser prompt must not be reused');
        await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
        await button.waitFor({state:'hidden'});
      }
      console.log('PASS native prompt',JSON.stringify(cfg),'consumed once; no forced download');
    }finally{await browser.close();}
  }
  const standalone=await setup(webkit,{device:devices['iPhone 15'],standalone:true,lang:'en'});
  try{assert.equal(await standalone.p.locator('.get-app-button').count(),0);}finally{await standalone.browser.close();}
  // Real Chromium checks the built manifest and service worker, not a synthetic event.
  const real=await chromium.launch();
  try{
    const ctx=await real.newContext();
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await ctx.newPage();await page.goto(origin);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:30000});
    const cdp=await ctx.newCDPSession(page);
    await cdp.send('Page.enable');const result=await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(result.installabilityErrors,[]);
    const manifest=await page.evaluate(async()=>(await fetch('/manifest.webmanifest')).json());
    assert.equal(manifest.id,'/');assert.equal(manifest.start_url,'/');assert.equal(manifest.display,'standalone');
    const mask=manifest.icons.find(i=>i.purpose==='maskable');assert.equal(mask.sizes,'512x512');
    const info=await page.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,512,512).data;let opaque=true;for(let i=3;i<a.length;i+=4)if(a[i]!==255)opaque=false;return {w:img.naturalWidth,h:img.naturalHeight,opaque};},mask.src);
    assert.deepEqual(info,{w:512,h:512,opaque:true});
    console.log('PASS real Chromium installability checks, root manifest, opaque maskable icon and active service worker.');
  }finally{await real.close();}
  assert.deepEqual(errors,[]);
  assert.ok(!requests.some(u=>/github\.com\/.*\.exe/i.test(u)),'No obsolete installer redirect');
}finally{await server.close();}
