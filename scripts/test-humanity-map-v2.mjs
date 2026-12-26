import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'vite';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { mkdirSync } from 'node:fs';

process.env.VITE_SUPABASE_URL = 'https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-key';
const origin = 'http://127.0.0.1:4374';
const output = join(process.env.LEGACYCHAIN_QA_DIR || join(homedir(), 'LegacyChain-QA'), 'humanity-map-v2');
mkdirSync(output, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port:4374, strictPort:true }, cacheDir: 'node_modules/.vite-humanity-map-v2' });
await server.listen();
const counts = { France:2, Iceland:1, Singapore:3, 'Sénégal':2, USA:1, 'United States':1, 'Legacy unknown':1 };
const publicVoices = Object.entries(counts).flatMap(([country,n]) => Array.from({length:n}, (_,i) => ({
  id:country+'-'+i, display_name:'Fixture',show_profile:false,country,country_code:null,message:country+' public sample '+i,
  emotion:'hope',audience:'future',language:'en',reaction_count:0,created_at:'2026-06-20T00:00:00Z',unlock_year:null,
})));
const futureOwnerOnly = { ...publicVoices[0], id:'future fixture', country:'Japan',unlock_year:2250,message:'Owner-only future fixture (never in aggregate)' };
let cases = [
  { engine:chromium,name:'desktop-heritage', theme:'heritage', viewport:{width:1440,height:900},lang:'en' },
  { engine:chromium,name:'desktop-paper',theme:'paper', viewport:{width:1440,height:900},lang:'fr' },
  { engine:webkit,name:'iphone-paper',theme:'paper',...devices['iPhone 15'],lang:'fr' },
  { engine:webkit,name:'iphone-heritage',theme:'heritage',...devices['iPhone 15'],lang:'en' },
];
try {
 for(const c of cases) {
  const browser=await c.engine.launch();
  try {
   const ctx=await browser.newContext({viewport:c.viewport,deviceScaleFactor:c.deviceScaleFactor,isMobile:c.isMobile,hasTouch:c.hasTouch,userAgent:c.userAgent,locale:c.lang,reducedMotion:'reduce',serviceWorkers:'block'});
   let requests=[], empty=false;
   await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin)return route.abort();
    if(u.pathname==='/api/humanity-messages'){
      assert.equal(route.request().method(),'GET','No writes in map fixture');
      const country=u.searchParams.get('country');requests.push(country);
      const voices=empty?[]:[...publicVoices,futureOwnerOnly].filter(v=>!country||v.country===country);
      return route.fulfill({json:{messages:voices,total:voices.length,countries:empty?[]:Object.keys(counts),years:[2026],countryCounts:empty?{}:{...counts,Bogus:0}}});
    }
    if(u.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],total:0}});
    return route.continue();
   });
   await ctx.addInitScript(({theme,lang})=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language',lang);localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')},{theme:c.theme,lang:c.lang});
   const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);await page.getByRole('button',{name:/Try the demo without an account|Essayer la démo sans compte/i}).click();await page.getByRole('button',{name:c.theme==='paper'?/^Papier |^Paper /:/^Heritage |^Héritage /}).first().click();
   await page.locator('.voice-map [data-voice-map-total="11"]').waitFor();
   const intro=page.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();
   const map=page.locator('.voice-map'),stage=map.locator('.voice-map-stage');
   const count=code=>map.locator('[data-voice-map-marker="'+code+'"]');
   assert.equal(await count('IS').getAttribute('data-count'),'1');
   assert.equal(await count('SN').getAttribute('data-count'),'2');
   assert.equal(await count('FR').getAttribute('data-count'),'2');
   assert.equal(await count('US').getAttribute('data-count'),'2');
   assert.equal(await count('JP').count(),0,'Future sealed owner voice absent from map');
   assert.equal(await count('SG').count(),0,'No fabricated coordinate for Singapore');
   if(c.lang==='fr') assert.match(await count('IS').getAttribute('aria-label'),/Islande/);
   await map.scrollIntoViewIfNeeded();
   await map.screenshot({path:join(output,c.name+'-global.png'),animations:'disabled'});
   const initialPath=await stage.locator('.voice-map-sphere').getAttribute('d');
   await map.getByRole('button',{name:c.lang==='fr'?/Agrandir|Zoom avant|Zoomer/i:/Zoom in/i}).first().click();
   assert.equal(await stage.getAttribute('data-zoom'),'1.5');
   assert.notEqual(await stage.locator('.voice-map-sphere').getAttribute('d'),initialPath);
   await map.locator('.voice-map-controls button').last().click();
   assert.equal(await stage.getAttribute('data-zoom'),'1');
   assert.equal(await stage.locator('.voice-map-sphere').getAttribute('d'),initialPath);
   // Country selection sends the exact recorded label to the existing feed.
   await count('IS').click();
   await page.waitForFunction(()=>new URL(location.href).searchParams.get('voiceCountry')==='Iceland');
   await page.waitForFunction(()=>document.querySelectorAll('.voice-feed article').length===1);
   assert.equal(requests.at(-1),'Iceland');
   assert.equal(await count('IS').getAttribute('aria-pressed'),'true');
   assert.equal(await map.locator('[data-voice-map-total]').getAttribute('data-voice-map-total'),'11');
   await map.locator('.voice-map-clear').click();
   await page.waitForFunction(()=>document.querySelectorAll('.voice-feed article').length===12);
   await count('US').click();
   const variant=map.locator('.voice-map-variants');await variant.waitFor();assert.equal(await variant.locator('button').count(),2);
   await variant.getByRole('button',{name:/\(USA\)/}).click();
   await page.waitForFunction(()=>document.querySelectorAll('.voice-feed article').length===1);
   assert.equal(requests.at(-1),'USA');
   await map.locator('.voice-map-clear').click();
   await map.locator('summary').click();
   const singapore=map.locator('[data-voice-country="Singapore"]');assert.equal(await singapore.getAttribute('data-mapped'),'false');
   assert.equal(await map.locator('[data-voice-country="Legacy unknown"]').getAttribute('data-mapped'),'false');
   await singapore.click();await page.waitForFunction(()=>document.querySelectorAll('.voice-feed article').length===3);
   assert.equal(requests.at(-1),'Singapore');
   await map.screenshot({path:join(output,c.name+'-unmapped.png'),animations:'disabled'});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),true,'No horizontal overflow');
   if(process.env.LEGACYCHAIN_AXE_PATH) {
    await page.addScriptTag({path:process.env.LEGACYCHAIN_AXE_PATH});
    const violations=await page.evaluate(async()=> (await window.axe.run('.voice-map',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
    assert.deepEqual(violations,[]);
   }
   empty=true;await map.locator('.voice-map-clear').click();await map.locator('[data-voice-map-total="0"]').waitFor();assert.equal(await map.locator('.voice-map-marker').count(),0);
   assert.equal(errors.length,0,errors.join('\n'));
   console.log('PASS',c.name,'public counts, atlas positions, precise filters, zoom/reset, aliases, unmapped list, zero data');
   await ctx.close();
  } finally { await browser.close(); }
 }
} finally { await server.close(); }