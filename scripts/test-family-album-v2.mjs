import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {mkdirSync} from 'node:fs';
const origin='http://127.0.0.1:4371',out=join(homedir(),'LegacyChain-QA','premium-v2-album');mkdirSync(out,{recursive:true});
const svg='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><rect width="600" height="400" fill="#e9dec0"/><circle cx="450" cy="100" r="46" fill="#d3ae68"/><path d="M0 300L160 155 300 280 430 170 600 320V400H0Z" fill="#5e8778"/><path d="M0 335L220 250 420 340 600 265V400H0Z" fill="#294b45"/></svg>').toString('base64');
const wav=Buffer.alloc(44+16000);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40);
const audio='data:audio/wav;base64,'+wav.toString('base64');
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-album-v2',server:{host:'127.0.0.1',port:4371,strictPort:true},plugins:[{name:'album-fixture',enforce:'pre',transform(code,id){
if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,');
if(id.endsWith('/src/lib/data.ts'))return code.replace('return {...base,text:existing?.text??extra??base.text};','return {...base,text:existing?.text??extra??base.text,...(base.id==="2"?{photo:'+JSON.stringify(svg)+'}:base.id==="3"?{audioUrl:'+JSON.stringify(audio)+'}:{})};');
}}]});await server.listen();
try{
 for(const test of [{engine:chromium,viewport:{width:1440,height:900},theme:'heritage',name:'desktop-heritage'},{engine:webkit,...devices['iPhone 15'],theme:'paper',name:'iphone-paper'}]){
 const b=await test.engine.launch();
 try{
 const ctx=await b.newContext({viewport:test.viewport,deviceScaleFactor:test.deviceScaleFactor,isMobile:test.isMobile,hasTouch:test.hasTouch,userAgent:test.userAgent,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.protocol==='data:')return r.continue();if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});return r.continue()});
 await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},test.theme);
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);await p.goto(origin);
 await p.getByRole('button',{name:'Try the demo without an account',exact:true}).click();await p.getByRole('button',{name:test.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
 const intro=p.locator('.workspace-intro');if(await intro.isVisible())await intro.locator('button').first().click();
 await p.getByRole('button',{name:'Menu',exact:true}).click();await p.locator('.workspace-drawer').getByRole('button',{name:'Family Legacy'}).click();
 const cards=p.locator('.family-memory-card');await cards.first().waitFor();assert.equal(await cards.count(),4);
 const photo=p.locator('[data-memory-kind=photo]');await photo.waitFor();await photo.locator('img').evaluate(el=>el.decode());
 await p.screenshot({path:join(out,test.name+'-album.png'),animations:'disabled'});
 if(process.env.LEGACYCHAIN_AXE_PATH){await p.addScriptTag({path:process.env.LEGACYCHAIN_AXE_PATH});const violations=await p.locator('.family-album-timeline').evaluate(async el=>(await window.axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));assert.deepEqual(violations,[]);}
 const box=await photo.locator('img').boundingBox();assert.ok(box.width>150);
 const search=p.getByRole('searchbox',{name:'Search loaded memories'});await search.fill('Marie');assert.equal(await cards.count(),1);await search.fill('not-a-real-memory');assert.equal(await cards.count(),0);await search.fill('');assert.equal(await cards.count(),4);
 const select=p.getByRole('combobox',{name:'Memory type'});await select.selectOption('photo');assert.equal(await cards.count(),1);await photo.getByRole('button',{name:/Open photo/i}).click();await p.locator('.media-photo-dialog').waitFor();await p.locator('.media-photo-dialog').getByRole('button',{name:/^close$/i}).last().click();
 await select.selectOption('audio');assert.equal(await cards.count(),1);await p.getByRole('slider',{name:'Playback position'}).waitFor();assert.equal(await p.locator('.audio-player audio').getAttribute('src'),audio);if(!test.isMobile)await p.waitForFunction(()=>document.querySelector('.audio-player audio')?.duration===1);
 await select.selectOption('capsule');assert.equal(await cards.count(),1);assert.equal(await cards.first().getByRole('button',{name:/Reply/i}).count(),0);await cards.first().locator('.capsule-cover[data-sealed=true]').waitFor();assert.equal(await cards.first().locator('.family-memory-text').count(),0);await cards.first().screenshot({path:join(out,test.name+'-capsule.png'),animations:'disabled'});
 await select.selectOption('all');const marie=cards.filter({hasText:'Marie'});await marie.getByRole('button',{name:/Read/i}).click();await p.getByRole('dialog').waitFor();await p.getByRole('dialog').getByRole('button',{name:/^close$/i}).click();
 await marie.getByRole('button',{name:/Reply/i}).click();assert.match(await p.locator('#family-compose textarea').inputValue(),/Marie/);
 assert.ok(await p.locator('.app-scroll-region').evaluate(e=>e.scrollWidth<=e.clientWidth+3));
 assert.deepEqual(errors,[]);
 console.log('PASS',test.name,'album, image viewer, audio metadata, search, type filtering, reading and replies');
 await ctx.close();
 }finally{await b.close()}
 }
}finally{await server.close()}
