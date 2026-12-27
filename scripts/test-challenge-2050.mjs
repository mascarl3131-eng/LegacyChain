import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {mkdirSync,readFileSync} from 'node:fs';
const origin='http://127.0.0.1:4297',out=join(homedir(),'LegacyChain-QA','challenge-2050');
mkdirSync(out,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4297,strictPort:true}});
try{
 for(const c of [{engine:chromium,name:'desktop-heritage-en',device:{viewport:{width:1440,height:900}},theme:'heritage',lang:'en'},{engine:webkit,name:'iphone-paper',device:devices['iPhone 15'],theme:'paper',lang:'fr'},{engine:chromium,name:'mobile-arabic',device:devices['Pixel 7'],theme:'heritage',lang:'ar'}]){
 const d=JSON.parse(readFileSync('src/lib/locales/'+c.lang+'.json','utf8'));
 const browser=await c.engine.launch();
 try {
 const ctx=await browser.newContext({...c.device,locale:c.lang,serviceWorkers:'block',acceptDownloads:true,reducedMotion:'reduce'});
 let posts=0,reject=true,secret='NEVER_SHARE_THIS_PRIVATE_TEXT',name='PRIVATE_NAME';
 await ctx.route('**/*',r=>{
 const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/humanity-messages'){
 if(r.request().method()==='POST'){posts++;const b=r.request().postDataJSON();assert.equal(b.unlockYear,'2050');assert.equal(b.message,secret);assert.equal(b.displayName,name);if(reject)return r.fulfill({status:422,json:{error:'Local test rejected'}});return r.fulfill({status:201,json:{message:{id:'fixture-private-id',display_name:name,message:secret,unlock_year:2050,created_at:'2026-12-27T00:00:00Z'}}});}
 return r.fulfill({json:{messages:[],total:0,countries:[],years:[],countryCounts:{},currentYear:2026,capsuleCounts:{sealed:4,opened:0}}});
 }
 if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],families:[],countries:[],years:[],total:0}});
 return r.continue();
 });
 await ctx.addInitScript(({theme,lang})=>{for(const [k,v] of Object.entries({'legacychain-onboarding':'1','legacychain-language':lang,'legacychain-theme':theme,'legacychain-theme-confirmed':'1','legacychain-install-dismissed':'1'}))localStorage.setItem(k,v);window.shared=[];window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async v=>window.copied.push(v)}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async v=>window.shared.push({url:v.url,name:v.files[0].name,type:v.files[0].type})});},{theme:c.theme,lang:c.lang});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);
 await p.goto(origin+'/?private-demo=NEVER_SHARE_THIS_TOKEN');
 await p.locator('.landing-page .challenge-2050').screenshot({path:join(out,c.name+'-landing.png'),animations:'disabled'});
 await p.locator('.landing-page .challenge-2050 button').click();
 assert.equal(new URL(p.url()).searchParams.get('challenge'),'2050');
 const themeBtn=p.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first();
 await themeBtn.click();
 const intro=p.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();
 const compose=p.locator('.humanity-compose');await compose.waitFor();
 assert.equal(await compose.locator('.unlock-select select').inputValue(),'2050');
 assert.equal(posts,0);
 await p.locator('.humanity-workspace .challenge-2050').screenshot({path:join(out,c.name+'-challenge.png'),animations:'disabled'});
 await compose.getByLabel(d.selectCountry).selectOption('FR');
 await compose.getByLabel(d.yourName,{exact:true}).fill(name);await compose.getByLabel(d.yourMsg).fill(secret);
 await compose.getByRole('button',{name:d.sealVoice,exact:true}).click();
 await p.getByText('Local test rejected',{exact:true}).waitFor();assert.equal(await p.locator('.capsule-share-receipt').count(),0);
 reject=false;await compose.getByRole('button',{name:d.sealVoice,exact:true}).click();
 const receipt=p.locator('.capsule-share-receipt');await receipt.locator('img').waitFor();assert.equal(posts,2);
 await p.waitForFunction(()=>document.querySelector('.capsule-share-image')?.naturalWidth===1080);
 assert.equal(await receipt.locator('img').evaluate(e=>e.naturalHeight),1350);
 assert(!((await receipt.innerText()).includes(secret)));assert(!((await receipt.innerText()).includes(name)));
 assert.equal(await receipt.locator('input').inputValue(),'https://thechainlegacy.com/?challenge=2050');
 const href=await receipt.locator('a[download]').getAttribute('href');assert(href.startsWith('blob:'));
 const imageBytes=await receipt.locator('img').evaluate(async e=>[...new Uint8Array(await (await fetch(e.src)).arrayBuffer())]);
 const {writeFileSync}=await import('node:fs');writeFileSync(join(out,c.name+'-card.png'),Buffer.from(imageBytes));
 assert.equal(await receipt.evaluate(e=>e.scrollWidth<=e.clientWidth+3),true);
 await receipt.screenshot({path:join(out,c.name+'-receipt.png'),animations:'disabled'});
 await receipt.getByRole('button',{name:d.shareAppCopy,exact:true}).click();
 assert.deepEqual(await p.evaluate(()=>window.copied),['https://thechainlegacy.com/?challenge=2050']);
 assert.deepEqual(await p.evaluate(()=>window.shared),[]);
 await receipt.getByRole('button',{name:d.shareAppSend,exact:true}).click();
 assert.deepEqual(await p.evaluate(()=>window.shared),[{url:'https://thechainlegacy.com/?challenge=2050',name:'LegacyChain-2050.png',type:'image/png'}]);
 const downloadEvent=p.waitForEvent('download');await receipt.locator('a[download]').click();const downloaded=await downloadEvent;assert.equal(downloaded.suggestedFilename(),'LegacyChain-2050.png');
 await receipt.getByRole('button',{name:d.close,exact:true}).click();assert.equal(await p.locator('.capsule-share-receipt').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS',c.name,'challenge preselect, rejected post no receipt, verified year, private data excluded, 1080x1350 PNG');
 await ctx.close();
 }finally{await browser.close()}
 }
}finally{await server.close()}
