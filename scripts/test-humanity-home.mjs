import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
const origin='http://127.0.0.1:4276';
const server=await preview({preview:{host:'127.0.0.1',port:4276,strictPort:true}});
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const exp=Math.floor(Date.now()/1000)+3600;
const session=(id,serial=0)=>({
  access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp,serial})+'.fixture',
  refresh_token:'fixture',expires_at:exp,token_type:'bearer',
  user:{id,email:id+'@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Fixture '+id}},
});
const first=session('first'),second=session('second');
const browser=await chromium.launch();
try{
 const ctx=await browser.newContext({locale:'en-US',viewport:{width:1440,height:900},serviceWorkers:'block'});
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.pathname==='/auth/v1/authorize')return r.fulfill({body:'Synthetic auth page',contentType:'text/html'});
  if(u.pathname==='/auth/v1/user')return r.fulfill({json:first.user});
  if(u.pathname==='/api/families')return r.fulfill({json:{families:[{family:{id:'fixture',name:'Fixture'}}]}});
  if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],books:[],total:0,countryCounts:{}}});
  if(u.origin!==origin)return r.fulfill({json:[]});
  return r.continue();
 });
 await ctx.addInitScript(({origin})=>{
  if(location.origin!==origin)return;
  localStorage.setItem('legacychain-onboarding','1');
  localStorage.setItem('legacychain-install-dismissed','1');
  localStorage.setItem('legacychain-language','en');
 },{origin});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
 const [req]=await Promise.all([page.waitForRequest(r=>new URL(r.url()).pathname==='/auth/v1/authorize'),page.getByRole('button',{name:'Continue with Google',exact:true}).click()]);
 const key='sb-'+new URL(req.url()).hostname.split('.')[0]+'-auth-token';
 await ctx.addInitScript(({origin,key,first})=>{if(location.origin===origin)localStorage.setItem(key,JSON.stringify(first));},{origin,key,first});
 await page.goto(origin);
 await page.getByRole('button',{name:/^Heritage /}).first().click();
 const content=page.locator('.app-scroll-region'),nav=page.locator('.workspace-sidebar nav button');
 await content.locator('[data-tab=humanity]').waitFor();
 await page.locator('.humanity-heading h1').waitFor();
 assert.equal(await nav.first().getAttribute('aria-current'),'page');
 await page.locator('.workspace-intro .workspace-dismiss').click();
 await nav.nth(1).click();
 await content.locator('[data-tab=chain]').waitFor();
 const emit=async(event,s)=>page.evaluate(({key,event,s})=>{
  if(s)localStorage.setItem(key,JSON.stringify(s));else localStorage.removeItem(key);
  const channel=new BroadcastChannel(key);channel.postMessage({event,session:s});setTimeout(()=>channel.close(),1000);
 },{key,event,s});
 const refreshed=session('first',1);
 await Promise.all([page.waitForRequest(r=>r.headers().authorization==='Bearer '+refreshed.access_token),emit('TOKEN_REFRESHED',refreshed)]);
 assert.equal(await nav.nth(1).getAttribute('aria-current'),'page','Refresh must not interrupt current tab');
 await emit('SIGNED_IN',second);
 await content.locator('[data-tab=humanity]').waitFor();
 assert.equal(await nav.first().getAttribute('aria-current'),'page');
 await nav.nth(1).click();await content.locator('[data-tab=chain]').waitFor();
 await emit('SIGNED_OUT',null);await page.getByRole('button',{name:'Try the demo without an account',exact:true}).waitFor();
 await page.getByRole('button',{name:'Try the demo without an account',exact:true}).click();
 await page.getByRole('button',{name:/^Heritage /}).first().click();
 await content.locator('[data-tab=humanity]').waitFor();
 assert.equal(await nav.first().getAttribute('aria-current'),'page');
 assert.deepEqual(errors,[]);
 console.log('PASS: first authenticated arrival, account change, refresh preserves navigation, sign-out and guest arrival.');
}finally{await browser.close();await server.close();}
