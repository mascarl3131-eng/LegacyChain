import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {mkdirSync,readFileSync} from 'node:fs';
const origin='http://127.0.0.1:4294',out=join(homedir(),'LegacyChain-QA','capsule-compose');
mkdirSync(out,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4294,strictPort:true}});
try{
 for (const c of [
  {engine:chromium,name:'desktop-heritage',device:{viewport:{width:1440,height:900}},theme:'heritage',lang:'en'},
  {engine:webkit,name:'iphone-paper',device:devices['iPhone 15'],theme:'paper',lang:'fr'},
 ]){
  const d=JSON.parse(readFileSync('src/lib/locales/'+c.lang+'.json','utf8'));
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({...c.device,locale:c.lang,serviceWorkers:'block',timezoneId:'Australia/Melbourne',reducedMotion:'reduce'});
   let year=2026,requests=0;
   const ordinary={id:'ordinary',display_name:'Fixture',show_profile:false,country:'France',country_code:'FR',message:'An ordinary voice for a local test.',emotion:'hope',audience:'future',language:c.lang,reaction_count:0,created_at:'2026-06-20T00:00:00Z',unlock_year:null};
   const capsule={...ordinary,id:'capsule',message:'A letter to the future, for a local test.',created_at:'2026-01-01T00:00:00Z',unlock_year:2027};
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/humanity-messages'){
     requests++;const opened=u.searchParams.get('capsules')==='opened';
     const messages=(opened?[]:[ordinary]).concat(year>=2027?[capsule]:[]);
     return r.fulfill({json:{messages,total:messages.length,countries:['France'],years:[2026],countryCounts:{France:messages.length},currentYear:year,capsuleCounts:{sealed:year===2026?4:3,opened:year===2026?0:1}}});
    }
    if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],families:[],countries:[],years:[],total:0}});
    return r.continue();
   });
   await ctx.addInitScript(({theme,lang})=>{for(const [k,v] of Object.entries({'legacychain-onboarding':'1','legacychain-language':lang,'legacychain-theme':theme,'legacychain-theme-confirmed':'1','legacychain-install-dismissed':'1'}))localStorage.setItem(k,v)},{theme:c.theme,lang:c.lang});
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);
   await p.clock.install({time:new Date('2026-12-31T23:59:00Z')});
   await p.goto(origin);await p.getByRole('button',{name:d.guestLogin,exact:true}).click();
   await p.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();
   const intro=p.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();
   await p.locator('.voice-card').waitFor();
   const count=p.locator('.humanity-capsule-count').first(),open=p.locator('.humanity-capsule-count.opened');
   await count.getByText('4',{exact:true}).waitFor();assert.equal(await p.getByText(capsule.message,{exact:true}).count(),0);
   await p.locator('.humanity-heading').screenshot({path:join(out,c.name+'-public-before.png'),animations:'disabled'});
   const initial=requests;year=2027;await p.clock.fastForward(65000);
   await count.getByText('3',{exact:true}).waitFor();assert.ok(requests>initial,'opening triggers refresh without reload');
   await open.getByText('1',{exact:true}).waitFor();
   const card=p.locator('article[data-capsule-state=opened]');await card.waitFor();
   await card.getByText(d.voiceCapsuleOpened,{exact:true}).waitFor();
   assert.equal(await card.locator('dl dt').allTextContents().then(x=>JSON.stringify(x)),JSON.stringify([d.capsulePostedOn,d.capsuleOpenedOn]));
   const dates=await card.locator('dl dd').allTextContents();
   const date=new Intl.DateTimeFormat(c.lang,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
   assert.deepEqual(dates,[date.format(new Date('2026-01-01T00:00:00Z')),date.format(new Date('2027-01-01T00:00:00Z'))]);
   assert.notEqual(await card.evaluate(e=>getComputedStyle(e).backgroundImage),await p.locator('article[data-capsule-state=none]').evaluate(e=>getComputedStyle(e).backgroundImage));
   await p.locator('.humanity-heading').screenshot({path:join(out,c.name+'-public-after.png'),animations:'disabled'});
   await card.screenshot({path:join(out,c.name+'-opened-card.png'),animations:'disabled'});
   await open.click();await p.locator('.opened-capsule-filter').waitFor();await p.waitForFunction(()=>document.querySelectorAll('.voice-card').length===1);
   assert.equal(await p.locator('article[data-capsule-state=opened]').count(),1);assert.equal(await p.getByText(ordinary.message,{exact:true}).count(),0);
   await p.locator('.opened-capsule-filter button').click();await p.waitForFunction(()=>document.querySelectorAll('.voice-card').length===2);
   assert.equal(await p.locator('.app-scroll-region').evaluate(e=>e.scrollWidth<=e.clientWidth+3),true);
   assert.deepEqual(errors,[]);console.log('PASS',c.name,'live UTC rollover, global count transfers sealed -> opened, badge+dates, color, opened filter and return to all.');
   await ctx.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}
