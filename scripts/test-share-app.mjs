import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import {mkdirSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

const origin='http://127.0.0.1:4386',out=join(homedir(),'LegacyChain-QA','share-app');
const url='https://thechainlegacy.com/';
mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4386,strictPort:true,watch:null,hmr:false},cacheDir:'node_modules/.vite-share-app'});
await server.listen();
try{
 for(const c of [
   {engine:chromium,device:{viewport:{width:1440,height:900}},theme:'heritage',lang:'fr',name:'desktop-heritage'},
   {engine:chromium,device:{viewport:{width:1440,height:900}},theme:'paper',lang:'en',name:'desktop-paper'},
   {engine:chromium,device:devices['Pixel 7'],theme:'heritage',lang:'fr',name:'android-heritage'},
   {engine:webkit,device:devices['iPhone 15'],theme:'paper',lang:'fr',name:'iphone-paper',fallback:true},
   {engine:chromium,device:{viewport:{width:320,height:620},isMobile:true,hasTouch:true},theme:'paper',lang:'ar',name:'narrow-rtl'},
 ]){
  const dict=JSON.parse(readFileSync('src/lib/locales/'+c.lang+'.json','utf8'));
  const browser=await c.engine.launch();
  try{
   const context=await browser.newContext({...c.device,locale:c.lang,serviceWorkers:'block',acceptDownloads:true,reducedMotion:'reduce'});
   await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)throw Error('Unexpected external request: '+u.origin);if(u.pathname.startsWith('/api/'))throw Error('Unexpected API request: '+u.pathname);return r.continue();});
   await context.addInitScript(({theme,lang,fallback})=>{
    for(const [k,v] of Object.entries({'legacychain-onboarding':'1','legacychain-language':lang,'legacychain-theme':theme,'legacychain-theme-confirmed':'1','legacychain-install-dismissed':'1'}))localStorage.setItem(k,v);
    window.copied=[];window.shared=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{if(fallback)throw Error('Denied');window.copied.push(value);}}});
    Object.defineProperty(navigator,'share',{configurable:true,value:async value=>{window.shared.push(value);}});
   },{theme:c.theme,lang:c.lang,fallback:!!c.fallback});
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);
   await p.goto(origin+'/?private-demo=DO-NOT-SHARE#temporary-token');
   const check=async(label,download=false)=>{
    const dlg=p.getByRole('dialog',{name:dict.shareApp,exact:true});
    await dlg.waitFor();
    assert.equal(await dlg.getByRole('textbox',{name:dict.shareAppUrl}).inputValue(),url);
    const img=dlg.getByRole('img',{name:dict.shareAppQRAlt});
    await img.evaluate(i=>i.decode());
    assert.ok(await img.evaluate(i=>i.naturalWidth===592&&i.naturalHeight===592));
    assert.equal(await dlg.getByRole('link',{name:dict.shareAppDownload}).getAttribute('download'),'LegacyChain-QR.png');
    await dlg.getByRole('button',{name:dict.shareAppCopy,exact:true}).click();
    if(c.fallback){await dlg.getByText(dict.shareAppCopyError,{exact:true}).waitFor();assert.equal(await dlg.getByRole('textbox').evaluate(e=>e.selectionEnd-e.selectionStart),url.length);}
    else{await dlg.getByText(dict.linkCopied,{exact:true}).waitFor();assert.equal(await p.evaluate(()=>window.copied.at(-1)),url);}
    await dlg.getByRole('button',{name:dict.shareAppSend,exact:true}).click();
    assert.deepEqual(await p.evaluate(()=>window.shared.at(-1)),{title:'LegacyChain',url});
    const dimensions=await dlg.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight,scroll:e.scrollWidth,client:e.clientWidth};});
    assert.ok(dimensions.left>=0&&dimensions.right<=dimensions.w+1&&dimensions.top>=0&&dimensions.bottom<=dimensions.h+1&&dimensions.scroll<=dimensions.client+2,JSON.stringify(dimensions));
    if(process.env.LEGACYCHAIN_AXE_PATH){
      if(!await p.evaluate(()=>!!window.axe))await p.addScriptTag({path:process.env.LEGACYCHAIN_AXE_PATH});
      const v=await dlg.evaluate(async e=>(await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
      assert.deepEqual(v,[]);
    }
    await dlg.screenshot({path:join(out,c.name+'-'+label+'.png'),animations:'disabled'});
    await img.screenshot({path:join(out,c.name+'-'+label+'-qr.png'),animations:'disabled'});
    if(download){const dl=p.waitForEvent('download');await dlg.getByRole('link',{name:dict.shareAppDownload}).click();await (await dl).saveAs(join(out,'downloaded-qr.png'));}
    await dlg.getByRole('button',{name:dict.close,exact:true}).click();
    await dlg.waitFor({state:'hidden'});
   };
   await p.getByRole('button',{name:dict.shareApp,exact:true}).click();
   await check('landing',c.name==='desktop-heritage');
   await p.waitForFunction(()=>document.activeElement?.classList.contains('landing-share-trigger'));
   await p.getByRole('button',{name:dict.guestLogin,exact:true}).click();
   await p.getByRole('button',{name:c.theme==='heritage'?/^Heritage |^Héritage /:/^Papier |^Paper /}).first().click();
   await p.getByRole('button',{name:'Menu',exact:true}).click();
   await p.locator('.workspace-drawer').getByRole('button',{name:dict.shareApp,exact:true}).click();
   await check('menu');
   await p.waitForFunction(()=>document.activeElement?.classList.contains('workspace-menu-toggle'));
   assert.deepEqual(errors,[]);
   console.log('PASS',c.name,'public QR, copy or fallback, native share, responsive modal, restored focus, no external request');
   await context.close();
  }finally{await browser.close();}
 }
}finally{await server.close();}
