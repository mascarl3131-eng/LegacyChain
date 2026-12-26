import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,webkit,devices} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
process.env.VITE_SUPABASE_URL='https://fixture.invalid';process.env.VITE_SUPABASE_ANON_KEY='fixture-anon';
const origin='http://127.0.0.1:4385', tag=process.argv[2]??'final', out=join(homedir(),'LegacyChain-QA','final-audit-'+tag);mkdirSync(out,{recursive:true});
const axePath=process.env.LEGACYCHAIN_AXE_PATH;assert.ok(axePath&&existsSync(axePath),'Accessibility tool required');
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-final-audit-v2',server:{host:'127.0.0.1',port:4385,strictPort:true,watch:null,hmr:false},plugins:[{name:'final-local-premium-fixture',enforce:'pre',transform(code,id){if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,')}}]});
await server.listen();
const results=[];
const d=JSON.parse(readFileSync('src/lib/locales/en.json','utf8'));Object.assign(d,JSON.parse(readFileSync('src/lib/connectEnglish.json','utf8')));
try{
 for(const theme of ['heritage','paper']) for(const c of [{engine:chromium,name:'desktop',viewport:{width:1440,height:900}},{engine:chromium,name:'android',...devices['Pixel 7']},{engine:webkit,name:'iphone',...devices['iPhone 15']}]) {
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({viewport:c.viewport,deviceScaleFactor:c.deviceScaleFactor,isMobile:c.isMobile,hasTouch:c.hasTouch,userAgent:c.userAgent,locale:'en-US',serviceWorkers:'block',reducedMotion:'reduce'});
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{families:[],messages:[],countries:[],years:[],countryCounts:{},total:0}});return r.continue();});
   await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language','en');},theme);
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
   const capture=async(name)=>{await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(100);await page.screenshot({path:join(out,theme+'-'+c.name+'-'+name+'.png'),animations:'disabled',caret:'hide'});const width=await page.evaluate(()=>{const el=document.querySelector('.app-scroll-region')??document.querySelector('.landing-page')??document.documentElement;return {scroll:el.scrollWidth,width:el.clientWidth}});assert.ok(width.scroll<=width.width+3,c.name+' '+name+' overflow '+JSON.stringify(width));
    if(axePath&&existsSync(axePath)){if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:axePath});const data=await page.evaluate(async()=>{const x=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return x.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,html:n.html.slice(0,250)}))}))});results.push({theme,case:c.name,name,violations:data});console.log(theme,c.name,name,data.map(v=>v.id+':'+v.nodes.length).join(',')||'pass');}
   };
   await page.goto(origin);await page.getByRole('button',{name:d.guestLogin,exact:true}).waitFor();await capture('landing');
   await page.getByRole('button',{name:d.guestLogin,exact:true}).click();await page.getByRole('button',{name:theme==='heritage'?/^Heritage /:/^Papier |^Paper /}).first().click();
   await page.locator('.workspace-intro').waitFor();await page.locator('.app-scroll-region progress').waitFor({state:'hidden'});await capture('intro');await page.locator('.workspace-intro button').first().click();
   const nav=async(name)=>{if(c.name==='desktop')await page.locator('.workspace-sidebar').getByRole('button',{name,exact:true}).click();else{await page.getByRole('button',{name:'Menu',exact:true}).click();await page.locator('.workspace-drawer').getByRole('button',{name,exact:true}).click();}await page.locator('.app-scroll-region progress').waitFor({state:'hidden'});};
   for(const [name,label] of [['humanity',d.navHumanity],['family',d.navFamilyLegacy],['tree',d.navTree],['connect',d.navOrigins],['journey',d.lifeJourneyTab],['book',d.navBook],['challenges',d.navChal]]) {
    await nav(label);await page.locator('.app-scroll-region').evaluate(e=>e.scrollTop=0);await capture(name);
    if(name==='humanity'){const cards=page.locator('article');assert.ok(await cards.count()>0);assert.equal(await cards.locator('.voice-translate').count(),await cards.count(),'Translate must be visible on every demo voice');}
    if(name==='family'){const read=page.locator('.app-scroll-region').getByRole('button',{name:/READ/i}).first();await read.click();await page.getByRole('dialog').waitFor();await capture('reader');await page.getByRole('dialog').getByRole('button',{name:d.close,exact:true}).click();await page.getByRole('button',{name:d.familyMuralTab,exact:true}).click();await capture('mural');}
    if(name==='connect'){await page.getByRole('button',{name:d.dnaMapTitle,exact:true}).click();await page.locator('.atlas-map').waitFor();await page.locator('[data-atlas-marker="FR"]').click();await page.locator('.app-scroll-region').evaluate(e=>e.scrollTop=0);await capture('atlas');}
    if(name==='book'){const area=page.locator('.book-premium-screen textarea').first();await area.waitFor();await area.fill('A fictional page for visual quality assurance.');await capture('book-writing');}
   }
   await page.getByRole('button',{name:'Menu',exact:true}).click();await capture('settings');
   assert.deepEqual(errors,[]);await ctx.close();
  }finally{await browser.close();}
 }
 if(tag!=='baseline' && axePath) assert.ok(results.every(r=>r.violations.length===0),'Final accessibility violations');
}finally{writeFileSync(join(out,'audit.json'),JSON.stringify(results,null,2));await server.close();}
