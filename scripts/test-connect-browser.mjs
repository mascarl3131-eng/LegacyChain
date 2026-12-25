import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';

registerHooks({resolve:(spec,context,next)=>next(spec.replace('/_lib/server.js','/_lib/server.ts'),context)});
Object.assign(process.env,{SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',VITE_SUPABASE_URL:'https://fixture.invalid',VITE_SUPABASE_ANON_KEY:'fixture-anon'});
const {default:handler}=await import('../api/connect.ts');
const ids=[1,2,3].map(n=>'00000000-0000-4000-8000-00000000000'+n);
const expires=Math.floor(Date.now()/1000)+3600;
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const fixtures=ids.map((id,n)=>({access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:id,exp:expires})+'.fixture',refresh_token:'fixture',expires_at:expires,token_type:'bearer',user:{id,email:'fixture'+n+'@example.invalid',email_confirmed_at:new Date().toISOString(),aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Fixture '+n}}}));
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ${ids.map(id=>"('"+id+"')").join(',')};`);
const migration=readdirSync('supabase/migrations').find(f=>f.endsWith('_legacychain_connect.sql'));
await db.exec(readFileSync('supabase/migrations/'+migration,'utf8'));
await db.exec(readFileSync('supabase/migrations/'+readdirSync('supabase/migrations').find(f=>f.endsWith('_connect_country_consent.sql')),'utf8'));
await db.exec('set role service_role');
const requests=[];
const actualFetch=globalThis.fetch;
globalThis.fetch=async(input,opt)=>{
 const url=new URL(input);
 if(url.origin!=='https://db.invalid')return actualFetch(input,opt);
 if(url.pathname==='/auth/v1/user'){
  const auth=new Headers(opt.headers).get('authorization');
  const fixture=fixtures.find(f=>auth==='Bearer '+f.access_token);
  return Response.json(fixture?.user??{message:'Invalid token'},{status:fixture?200:401});
 }
 assert.equal(url.pathname,'/rest/v1/rpc/connect_operation');
 assert.equal(new Headers(opt.headers).get('authorization'),'Bearer fixture-service');
 const body=JSON.parse(opt.body);
 requests.push(body);
 try{const {rows}=await db.query('select public.connect_operation($1,$2,$3::jsonb) result',[body.p_user,body.p_action,JSON.stringify(body.p)]);return Response.json(rows[0].result);}
 catch(e){return Response.json({code:e.code,message:'fixture database failure'},{status:400});}
};
async function api(method,authorization,body){
 const headers=new Headers();
 const res={setHeader(k,v){headers.set(k,v)},status(code){this.code=code;return this},json(payload){this.payload=payload;return this}};
 await handler({method,headers:{authorization},body},res);
 assert.equal(headers.get('Cache-Control'),'private, no-store');
 return {code:res.code,payload:res.payload};
}
assert.equal((await api('GET','Bearer invalid')).code,401);
assert.equal((await api('POST','Bearer '+fixtures[0].access_token,{action:'create',label:'invalid',cm:10000,provider:'AncestryDNA',relationship:'cousin',consent:true})).code,400);
assert.equal(requests.length,0);
const origin='http://127.0.0.1:4271';
const server=await createServer({server:{host:'127.0.0.1',port:4271,strictPort:true}});
await server.listen();
const out=join(homedir(),'LegacyChain-QA','connect');mkdirSync(out,{recursive:true});
const desktop=await chromium.launch();
const mobile=await webkit.launch();
try{
 const boot=async(browser,fixture,lang,theme,options)=>{
  const context=await browser.newContext({...options,locale:lang==='fr'?'fr-FR':'en-US',serviceWorkers:'block',reducedMotion:'reduce'});
  await context.routeWebSocket('**/*',s=>s.close());
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.pathname==='/api/connect'){
    const result=await api(req.method(),req.headers().authorization,req.method()==='POST'?req.postDataJSON():undefined);
    return route.fulfill({status:result.code,json:result.payload});
   }
   if(url.pathname==='/rest/v1/premium_entitlements')return route.fulfill({json:[{status:'active',product_code:'legacychain_lifetime'}]});
   if(url.pathname==='/auth/v1/user')return route.fulfill({json:fixture?.user??{}});
   if(url.pathname==='/auth/v1/authorize')return route.fulfill({contentType:'text/html',body:'Fixture'});
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{families:[],messages:[],countries:[],years:[],countryCounts:{},total:0}});
   if(url.origin!==origin)return route.fulfill({status:204});
   return route.continue();
  });
  await context.addInitScript(({locale,theme,fixture,origin})=>{
   if(location.origin!==origin)return;
   localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('legacychain-language',locale);
   if(fixture)localStorage.setItem('sb-fixture-auth-token',JSON.stringify(fixture));
  },{locale:lang,theme,fixture,origin});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(origin);
  if(!fixture){
   await page.getByRole('button',{name:/continue without an account|continuer sans compte/i}).click();
   await page.getByRole('button',{name:theme==='paper'?/^Paper |^Papier /:/^Heritage |^Héritage /}).first().click();
  }
  const intro=page.locator('.workspace-intro');if(await intro.isVisible())await intro.locator('button').first().click();
  const nav=page.locator(options.viewport?.width>900?'.workspace-sidebar':'.mobile-tab-bar');
  await nav.getByRole('button',{name:/Origins & DNA|Origines & ADN/i}).click();
  await page.locator('.connect-dashboard').waitFor();
  return {page,context,errors};
 };
 const guest=await boot(desktop,null,'en','heritage',{viewport:{width:1440,height:920}});
 await guest.page.getByRole('button',{name:'Family B',exact:true}).click();
 await guest.page.locator('.connect-sample-detail').getByRole('heading',{name:'Family B'}).waitFor();
 await guest.page.screenshot({path:join(out,'desktop-demo.png'),animations:'disabled'});
 assert.deepEqual(guest.errors,[]);await guest.context.close();
 const A=await boot(desktop,fixtures[0],'en','heritage',{viewport:{width:1440,height:920}});
 const B=await boot(mobile,fixtures[1],'fr','paper',devices['iPhone 15']);
 const C=await boot(desktop,fixtures[2],'en','heritage',{viewport:{width:1280,height:850}});
 const p=A.page,q=B.page,r=C.page;
 const action=p.getByRole('button',{name:'Enter a reported match',exact:true});await action.click();
 await p.getByLabel('Your chosen family label').fill('Fixture A');
 await p.locator('.connect-file input[type=file]').setInputFiles({name:'matches.csv',mimeType:'text/csv',buffer:Buffer.from('provider,cm,segments,relationship\nAncestryDNA,173.45,8,Possible cousin')});
 await p.waitForFunction(()=>document.querySelector('input[type=number]').value==='173.45');
 assert.equal(await p.getByLabel('Possible relationship').inputValue(),'Possible cousin');
 const submit=p.getByRole('button',{name:'Create an invitation',exact:true});
 assert.equal(await submit.isEnabled(),false);
 await p.locator('.connect-consent input').check();await submit.click();
 const codefield=p.locator('.connect-code code');await codefield.waitFor();
 const code=await codefield.innerText();assert.match(code,/^[A-Za-z0-9_-]{43}$/);
 await q.getByRole('button',{name:'Rejoindre avec un code',exact:true}).click();
 await q.getByLabel('Nom choisi pour votre famille').fill('Fixture B');
 await q.getByLabel('Code d’invitation privé').fill(code);
 await q.locator('.connect-consent input').check();
 await q.locator('form').getByRole('button',{name:'Rejoindre avec un code',exact:true}).click();
 await q.locator('.connect-detail').getByText('En attente',{exact:true}).waitFor();
 assert.equal(await q.getByText('173,45 cM').count(),0);
 await p.getByRole('button',{name:'Refresh app',exact:true}).click();
 await p.locator('.connect-detail').getByRole('button',{name:'Confirm connection',exact:true}).click();
 await p.locator('.connect-detail').getByText('Connected',{exact:true}).waitFor();assert.equal(await p.locator('.connect-code').count(),0);
 await q.getByRole('button',{name:/Rafraichir/}).click();
 await q.getByText('173,45 cM',{exact:true}).waitFor();
 await q.getByLabel('Votre pays (facultatif)').selectOption('AU');await Promise.all([q.waitForResponse(r=>r.url().endsWith('/api/connect')&&r.request().method()==='POST'),q.getByRole('button',{name:'Enregistrer le pays',exact:true}).click()]);await q.getByRole('button',{name:'Enregistrer le pays',exact:true}).waitFor();
 await q.waitForFunction(()=>document.querySelector('[aria-label="Votre pays (facultatif)"]')?.value==='AU');
 await p.getByRole('button',{name:'Refresh app',exact:true}).click();await p.getByText('Country shared by the connection: Australia',{exact:true}).waitFor();
 await p.getByRole('button',{name:'GEOGRAPHIC DISTRIBUTION',exact:true}).click();await p.locator('[data-atlas-marker="AU"]').waitFor();await p.locator('[data-atlas-marker="AU"]').click();await p.locator('.atlas-detail').getByText('Fixture B',{exact:true}).waitFor();
 await q.getByLabel('Votre pays (facultatif)').selectOption('');await Promise.all([q.waitForResponse(r=>r.url().endsWith('/api/connect')&&r.request().method()==='POST'),q.getByRole('button',{name:'Enregistrer le pays',exact:true}).click()]);
 await p.getByRole('button',{name:'Family network',exact:true}).first().click();await p.locator('.connect-detail').waitFor();await p.getByRole('button',{name:'GEOGRAPHIC DISTRIBUTION',exact:true}).click();await p.locator('.atlas-panel').waitFor();await p.waitForFunction(()=>!document.querySelector('[data-atlas-marker="AU"]'));
 await p.getByRole('button',{name:'Family network',exact:true}).first().click();await p.locator('.connect-detail').waitFor();
 await p.locator('.connect-detail textarea').fill('A fictional ancestor hypothesis.');
 await p.locator('.connect-detail').getByRole('button',{name:'Save message',exact:true}).click();
 await p.locator('.connect-posts').getByText('A fictional ancestor hypothesis.',{exact:true}).waitFor();
 await q.getByRole('button',{name:/Rafraichir/}).click();
 await q.locator('.connect-posts').getByText('A fictional ancestor hypothesis.',{exact:true}).waitFor();await q.locator('.connect-ancestor-diagram').getByText('A fictional ancestor hypothesis.',{exact:true}).waitFor();
 await r.getByRole('button',{name:'Refresh app',exact:true}).click();
 assert.equal(await r.getByText('A fictional ancestor hypothesis.',{exact:true}).count(),0);
 // Share an original synthetic image, not a personal photo; actual browser JPEG conversion.
 await p.locator('.connect-detail form select').selectOption('photo');
 const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=90;const ctx=c.getContext('2d');ctx.fillStyle='#17304b';ctx.fillRect(0,0,120,90);ctx.fillStyle='#f9e0aa';ctx.fillRect(20,20,80,50);return c.toDataURL('image/png').split(',')[1];});
 await p.locator('.connect-detail input[type=file]').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await p.locator('.connect-detail form img.connect-photo').waitFor();
 await p.locator('.connect-detail textarea').fill('Synthetic family photo');
 await p.locator('.connect-detail').getByRole('button',{name:'Save message',exact:true}).click();
 await p.getByText('Synthetic family photo',{exact:true}).waitFor();
 const connectedList=await api('GET','Bearer '+fixtures[0].access_token);
 const bridge=connectedList.payload.bridges[0];const pic=bridge.posts.find(p=>p.kind==='photo');
 assert.equal('photo' in pic,false);
 assert.equal((await api('POST','Bearer '+fixtures[2].access_token,{action:'getPhoto',id:bridge.id,postId:pic.id})).code,409);
 await q.getByRole('button',{name:/Rafraichir/}).click();
 await q.getByText('Synthetic family photo',{exact:true}).waitFor();
 await q.getByRole('button',{name:'Voir la photo',exact:true}).click();
 await q.locator('.connect-post img').waitFor();
 await q.waitForFunction(()=>document.querySelector('.connect-post img')?.naturalWidth===120);
 assert.match(await q.locator('.connect-post img').getAttribute('src'),/^data:image\/jpeg;base64,\/9j\//);
 await p.screenshot({path:join(out,'desktop-connected.png'),animations:'disabled'});
 await q.screenshot({path:join(out,'mobile-connected.png'),animations:'disabled'});
 const overflow=await q.locator('.connect-workspace').evaluate(e=>e.scrollWidth>e.clientWidth+2);assert.equal(overflow,false);
 // Redaction and identity are enforced at the API boundary, not only in the UI.
 assert.equal(requests.some(x=>x.p?.hash===code),false);
 assert.equal(requests.some(x=>x.p?.token===code),false);
 await q.getByRole('button',{name:'Bloquer la personne',exact:true}).click();
 await q.locator('.connect-list-item').waitFor({state:'detached'});
 await p.getByRole('button',{name:'Refresh app',exact:true}).click();
 await p.locator('.connect-list-item').waitFor({state:'detached'});
 assert.equal(await p.locator('.connect-posts').getByText('A fictional ancestor hypothesis.',{exact:true}).count(),0);
 assert.equal((await api('POST','Bearer '+fixtures[0].access_token,{action:'getPhoto',id:bridge.id,postId:pic.id})).code,409);
 // Import remains distinct from matching, and no example origins in signed-in account.
 await p.getByRole('button',{name:'GEOGRAPHIC DISTRIBUTION',exact:true}).click();
 const file=p.locator('input[type=file]');await file.waitFor({state:'attached'});
 assert.equal(await p.locator('input[type=number]').count(),0);
 await file.setInputFiles({name:'origins.csv',mimeType:'text/csv',buffer:Buffer.from('France,62.5\nJapan,37.5')});
 await p.getByRole('button',{name:/USE THESE RESULTS/i}).click();
 assert.deepEqual(await p.locator('input[type=number]').evaluateAll(es=>es.map(e=>e.value)),['62.5','37.5']);
 await file.setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('[{"country":"France","percent":120}]')});
 await p.getByText(/Invalid or ambiguous report/).waitFor();
 assert.equal(await p.getByRole('button',{name:/USE THESE RESULTS/i}).count(),0);
 await p.screenshot({path:join(out,'desktop-origins.png'),animations:'disabled'});
 for(const c of [A,B,C]){assert.deepEqual(c.errors,[]);await c.context.close();}
 console.log('Connect browser/API/database: two separate accounts, consent, code redemption, confirmation, private notes and photos, visual ancestor hypothesis, outsider, blocking, geographic import, desktop and iPhone passed.');
}finally{await desktop.close();await mobile.close();await server.close();await db.close();globalThis.fetch=actualFetch;}
