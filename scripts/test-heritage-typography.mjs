import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
const origin='http://127.0.0.1:4377',out=join(homedir(),'LegacyChain-QA','heritage-classical');mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4377,strictPort:true,watch:null,hmr:false},cacheDir:'node_modules/.vite-heritage-classical',plugins:[{name:'type-fixture',enforce:'pre',transform(code,id){if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,')}}]});await server.listen();
try{
for(const c of [{engine:chromium,device:{viewport:{width:1440,height:900}},theme:'heritage',name:'desktop-heritage'},{engine:webkit,device:devices['iPhone 15'],theme:'heritage',name:'iphone-heritage'},{engine:chromium,device:{viewport:{width:1440,height:900}},theme:'paper',name:'desktop-paper'}]){
const b=await c.engine.launch();try{
const ctx=await b.newContext({...c.device,locale:'fr-FR',serviceWorkers:'block',reducedMotion:'reduce'});
await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],countryCounts:{},total:0}});return r.continue();});
await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','fr');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},c.theme);
const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(origin);await p.getByRole('button',{name:'Essayer la démo sans compte',exact:true}).click();await p.getByRole('button',{name:c.theme==='heritage'?/^Heritage |^Héritage /:/^Papier /}).first().click();await p.locator('.humanity-heading h1').waitFor();const dismiss=p.locator('.workspace-intro .workspace-dismiss');if(await dismiss.isVisible())await dismiss.click();await p.evaluate(()=>document.fonts.ready);
const heading=await p.locator('.humanity-heading h1').evaluate(el=>getComputedStyle(el).fontFamily);
const prose=await p.locator('.humanity-heading p').first().evaluate(el=>getComputedStyle(el).fontFamily);
const palette=await p.evaluate(()=>{const s=getComputedStyle(document.documentElement);return [s.getPropertyValue('--void').trim().toLowerCase(),s.getPropertyValue('--text').trim().toLowerCase(),s.getPropertyValue('--menu-active').trim().toLowerCase()]});
if(c.theme==='heritage'){assert.match(heading,/Cormorant Garamond/);assert.match(prose,/Lora Variable/);assert.equal(await p.evaluate(()=>document.fonts.check('600 20px "Cormorant Garamond"','Écriture ancienne')),true);assert.deepEqual(palette,['#091424','#f7f1df','#edca87']);}
else{assert.doesNotMatch(heading,/Cormorant Garamond/);assert.deepEqual(palette,['#f1f0e9','#23302c','#285c53']);}
const snap=async(name)=>{await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,c.name+'-'+name+'.png'),animations:'disabled'});const width=await p.locator('.app-scroll-region').evaluate(e=>({scroll:e.scrollWidth,width:e.clientWidth}));assert.ok(width.scroll<=width.width+3,JSON.stringify(width));};
await snap('humanity');
await p.getByRole('button',{name:'Menu',exact:true}).click();const drawer=p.locator('.workspace-drawer');await drawer.getByRole('button',{name:/Héritage familial|Famille/i}).first().click();await p.locator('.family-memory-card').first().waitFor();await snap('family');
if(c.theme==='heritage')assert.match(await p.locator('.family-memory-text').first().evaluate(e=>getComputedStyle(e).fontFamily),/Lora Variable/);
if(process.env.LEGACYCHAIN_AXE_PATH){await p.addScriptTag({path:process.env.LEGACYCHAIN_AXE_PATH});const result=await p.locator('.app-scroll-region').evaluate(async el=>(await window.axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));assert.deepEqual(result,[]);}
assert.deepEqual(errors,[]);console.log('PASS',c.name,'typography, unchanged palette, navigation, no overflow');
await ctx.close();
}finally{await b.close();}
}
}finally{await server.close();}
