import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'vite';

const origin='http://127.0.0.1:4376';
const fixtureHost='https://offer-fixture.invalid';
const tag=process.argv[2] || 'v2';
const out=process.env.PREMIUM_OFFER_V2_SCREENSHOTS || join(homedir(),'LegacyChain-QA','premium-offer-v2');
mkdirSync(out,{recursive:true});
process.env.VITE_SUPABASE_URL=fixtureHost;
process.env.VITE_SUPABASE_ANON_KEY='fixture-anon';
const server=await createServer({
 mode:'offerfixture',
 server:{host:'127.0.0.1',port:4376,strictPort:true},
 cacheDir:'node_modules/.vite-offer-v2-fixture',
});
await server.listen();
const cases=[
 {name:'pc-heritage',engine:chromium,device:{viewport:{width:1440,height:900}},theme:'heritage',lang:'en'},
 {name:'pc-paper',engine:chromium,device:{viewport:{width:1280,height:850}},theme:'paper',lang:'fr'},
 {name:'mobile-heritage',engine:chromium,device:devices['Pixel 7'],theme:'heritage',lang:'en'},
 {name:'mobile-paper',engine:webkit,device:devices['iPhone 15'],theme:'paper',lang:'fr'},
 {name:'narrow-rtl-paper',engine:chromium,device:{viewport:{width:320,height:650}},theme:'paper',lang:'ar'},
];
const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const exp=Math.floor(Date.now()/1000)+3600;
const fixture={
 access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:'buyer-fixture',exp})+'.fixture',
 refresh_token:'fixture-refresh',expires_at:exp,expires_in:3600,token_type:'bearer',
 user:{id:'buyer-fixture',email:'offer@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Fixture Buyer'}}
};
const axePath=process.env.LEGACYCHAIN_AXE_PATH || join(homedir(),'Downloads','app','LegacyChain-QA-Dec18','quality-01','audit-tools','node_modules','axe-core','axe.min.js');
const contrastLum=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
const contrast=(fg,bg)=>(Math.max(contrastLum(fg),contrastLum(bg))+.05)/(Math.min(contrastLum(fg),contrastLum(bg))+.05);

async function setup(browser,c,signedIn) {
 const context=await browser.newContext({...c.device,locale:c.lang,reducedMotion:'reduce',serviceWorkers:'block'});
 let checkoutCalls=0,authCalls=0,checkoutMode='error',release;
 const checkoutGate=new Promise(resolve=>{release=resolve});
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  const path=url.pathname;
  if(url.origin===fixtureHost){
    if(path==='/auth/v1/user')return route.fulfill({json:fixture.user});
    if(path==='/auth/v1/token')return route.fulfill({json:fixture});
    if(path==='/auth/v1/authorize'){authCalls++;return route.fulfill({contentType:'text/html',body:'Synthetic sign-in; no Google request.'})}
    if(path==='/rest/v1/premium_entitlements')return route.fulfill({json:[]});
    return route.fulfill({status:204});
  }
  if(url.origin!==origin)return route.abort();
  if(path==='/api/create-checkout-session'){
    checkoutCalls++;
    assert.equal(route.request().method(),'POST');
    assert.equal(route.request().headers().authorization,'Bearer '+fixture.access_token);
    assert.equal(route.request().postDataJSON().accessToken,fixture.access_token);
    await checkoutGate;
    return checkoutMode==='error'
      ?route.fulfill({status:503,json:{error:'Synthetic checkout unavailable.'}})
      :route.fulfill({json:{url:origin+'/fixture-checkout-destination'}});
  }
  if(path==='/fixture-checkout-destination')return route.fulfill({contentType:'text/html',body:'Synthetic checkout destination'});
  if(path==='/api/families')return route.fulfill({json:{families:[{family:{id:'fixture-family',name:'Fixture'}}]}});
  if(path.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],total:0,countryCounts:{},books:[]}});
  return route.continue();
 });
 await context.routeWebSocket('**/*',ws=>ws.close());
 await context.addInitScript(({origin,theme,lang,signedIn,fixture})=>{
  if(location.origin!==origin)return;
  localStorage.setItem('legacychain-onboarding','1');
  localStorage.setItem('legacychain-theme',theme);
  localStorage.setItem('legacychain-theme-confirmed','1');
  localStorage.setItem('legacychain-install-dismissed','1');
  localStorage.setItem('legacychain-language',lang);
  if(signedIn)localStorage.setItem('sb-offer-fixture-auth-token',JSON.stringify(fixture));
 },{origin,theme:c.theme,lang:c.lang,signedIn,fixture});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);
 const d=JSON.parse(readFileSync('src/lib/locales/'+c.lang+'.json','utf8'));
 if(!signedIn){
   await page.getByRole('button',{name:d.guestLogin,exact:true}).click();
   await page.getByRole('button',{name:c.theme==='paper'?/^Papier |^Paper /:/^Heritage /}).first().click();
 }
 const open=async()=>{
   await page.getByRole('button',{name:'Menu',exact:true}).click();
   await page.locator('.workspace-drawer-upgrade button').click();
   const offer=page.locator('dialog[aria-labelledby="upgrade-title"]');
   await offer.waitFor({state:'visible'});
   return offer;
 };
 return {context,page,errors,d,open,counts:()=>({checkoutCalls,authCalls}),release,success:()=>{checkoutMode='success'}};
}

async function inspect(page,offer,c,d,signedIn) {
 const expected=new Intl.NumberFormat(c.lang,{style:'currency',currency:'EUR'}).format(9.99);
 assert.equal(await offer.locator('bdi').textContent(),expected);
 assert.equal(await offer.locator('.premium-offer-features li').count(),6);
 for(const key of ['f1','f2Video','f3','f4','f5','originsTitle']) {
   assert.ok((await offer.locator('.premium-offer-features').textContent()).includes(d[key]),c.name+' feature '+key);
 }
 for(const doc of ['terms','refund']){
   const link=offer.locator('a[href="/legal/'+doc+'.html"]');
   assert.equal(await link.count(),1);
   assert.equal(await link.getAttribute('target'),'_blank');
   assert.match(await link.getAttribute('rel'),/noopener/);
 }
 assert.equal(await offer.locator('button').count(),2);
 const cta=offer.getByRole('button',{name:signedIn?d.unlockBtn:d.googleLogin,exact:true});
 assert.ok(await cta.isVisible());
 const box=await cta.boundingBox();assert.ok(box.width>=44&&box.height>=44);
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:join(out,tag+'-'+c.name+'-'+(signedIn?'member':'guest')+'.png'),animations:'disabled'});
 if(tag==='baseline')return;
 const metrics=await offer.evaluate(el=>{
    const card=el.querySelector('.premium-offer-card'), cta=el.querySelector('.premium-offer-cta,.premium-offer-google');
    const cs=getComputedStyle(card), bg=cs.backgroundColor;
    const items=[el.querySelector('#upgrade-title'),el.querySelector('bdi'),...el.querySelectorAll('.premium-offer-features li'),...el.querySelectorAll('.premium-offer-links a')];
    return {width:card.clientWidth,scroll:card.scrollWidth,dialogWidth:el.clientWidth,dialogScroll:el.scrollWidth,bg,fg:items.map(x=>getComputedStyle(x).color),ctaBg:getComputedStyle(cta).backgroundColor,ctaFg:getComputedStyle(cta).color};
 });
 assert.ok(metrics.scroll<=metrics.width+1,c.name+' card horizontal overflow');
 assert.ok(metrics.dialogScroll<=metrics.dialogWidth+1,c.name+' dialog horizontal overflow');
 assert.ok(contrast(metrics.ctaFg,metrics.ctaBg)>=4.5,c.name+' CTA contrast');
 for(const fg of metrics.fg)assert.ok(contrast(fg,metrics.bg)>=4.5,c.name+' contrast '+fg+'/'+metrics.bg);
 if(existsSync(axePath)){
   await page.addScriptTag({path:axePath});
   const result=await offer.evaluate(async node=>(await window.axe.run(node,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)})));
   assert.deepEqual(result,[],c.name+' axe '+JSON.stringify(result));
 }
 assert.ok(await offer.evaluate(el=>el.contains(document.activeElement)));
}

try{
 for(const c of cases){
  const browser=await c.engine.launch();
  try{
   const guest=await setup(browser,c,false);
   try{
    let offer=await guest.open();
    await inspect(guest.page,offer,c,guest.d,false);
    assert.equal(guest.counts().checkoutCalls,0);
    await guest.page.keyboard.press('Escape');await offer.waitFor({state:'hidden'});
    offer=await guest.open();
    await offer.getByRole('button',{name:guest.d.close,exact:true}).click();await offer.waitFor({state:'hidden'});
    offer=await guest.open();
    await offer.getByRole('button',{name:guest.d.googleLogin,exact:true}).click();
    await guest.page.waitForURL(url=>url.origin===fixtureHost);
    assert.deepEqual(guest.counts(),{checkoutCalls:0,authCalls:1});
    assert.deepEqual(guest.errors,[]);
   }finally{await guest.context.close()}
   if(tag!=='baseline' && ['pc-heritage','mobile-paper'].includes(c.name)){
    const member=await setup(browser,c,true);
    try{
      const offer=await member.open();
      await inspect(member.page,offer,c,member.d,true);
      assert.deepEqual(member.counts(),{checkoutCalls:0,authCalls:0});
      const buy=offer.getByRole('button',{name:member.d.unlockBtn,exact:true});
      const checkoutRequest=member.page.waitForRequest(req=>new URL(req.url()).pathname==='/api/create-checkout-session');
      await buy.click();
      const loading=offer.getByRole('button',{name:member.d.checkoutStarting,exact:true});
      await loading.waitFor({timeout:15000});
      assert.ok(await loading.isDisabled());
      assert.equal(await loading.getAttribute('aria-busy'),'true');
      await checkoutRequest;
      member.release();
      await offer.getByRole('alert').waitFor();
      assert.ok((await offer.getByRole('alert').textContent()).includes('Synthetic checkout unavailable.'));
      assert.equal(member.counts().checkoutCalls,1);
      assert.ok(await buy.isEnabled());
      member.success();
      await buy.click();
      await member.page.waitForURL(origin+'/fixture-checkout-destination');
      assert.deepEqual(member.counts(),{checkoutCalls:2,authCalls:0});
      assert.deepEqual(member.errors,[]);
    }finally{await member.context.close()}
   }
   console.log('PASS',tag,c.name,'price, benefits, policy links, responsive, sign-in / fixture checkout');
  }finally{await browser.close()}
 }
}finally{await server.close()}
