import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
import {createServer} from 'vite';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {existsSync,mkdirSync} from 'node:fs';
const origin='http://127.0.0.1:4378', family=randomUUID(), otherFamily=randomUUID();
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-mural-cloud-qa',
  server:{host:'127.0.0.1',port:4378,strictPort:true,watch:null,hmr:false},
  plugins:[{name:'mural-premium-fixture',enforce:'pre',transform(code,id){
    if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: true,');
  }}]});
await server.listen();let browser;
const shared=new Map();let writes=0,otherRequests=0;
const out=join(homedir(),'LegacyChain-QA','shared-mural');mkdirSync(out,{recursive:true});
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function device(cfg,id,familyId,theme='paper'){
  const ctx=await browser.newContext({...cfg,serviceWorkers:'block',locale:'en-US',reducedMotion:'reduce'});
  const exp=Math.floor(Date.now()/1000)+3600;
  const fixture={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp})+'.fixture',refresh_token:'offline',expires_at:exp,token_type:'bearer',user:{id,email:'qa@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Fixture'}}};
  const p=await ctx.newPage();p.setDefaultTimeout(18000);
  p.on('dialog',d=>d.accept());
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.pathname==='/rest/v1/premium_entitlements')return r.fulfill({json:[{status:'active',product_code:'legacychain_lifetime'}]});
    if(u.pathname==='/auth/v1/user')return r.fulfill({json:fixture.user});
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/api/families')return r.fulfill({json:{families:[{family:{id:familyId,name:'Fixture Family'},role:'owner'}]}});
    if(u.pathname==='/api/family-books'&&u.searchParams.get('resource')==='artworks')return r.fulfill({json:{artworks:[],hasMore:false}});
    if(u.pathname==='/api/family-books'&&u.searchParams.get('resource')==='mural'){
      assert.equal(req.headers().authorization,'Bearer '+fixture.access_token);
      const previous=shared.get(familyId)??null;
      if(familyId===otherFamily)otherRequests++;
      if(req.method()==='GET'){assert.equal(u.searchParams.get('familyId'),familyId);return r.fulfill({json:{mural:previous}});}
      assert.equal(req.method(),'PUT');
      const body=req.postDataJSON();assert.equal(body.familyId,familyId);
      if(body.expectedRevision!==(previous?.revision??null))return r.fulfill({status:409,json:{error:'conflict'}});
      const next={png:body.png,revision:randomUUID(),updatedAt:new Date().toISOString()};
      writes++;shared.set(familyId,next);return r.fulfill({json:{mural:next}});
    }
    if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});
    return r.continue();
  });
  await ctx.addInitScript(({fixture,theme})=>{
    localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','en');
    localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');
    localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('sb-preview-auth-token',JSON.stringify(fixture));
  },{fixture,theme});
  await p.goto(origin+'/');
  await p.getByRole('button',{name:'Menu',exact:true}).click();
  await p.locator('.workspace-drawer').getByRole('button',{name:'Family Legacy',exact:true}).click();
  await p.locator('.app-scroll-region').getByRole('button',{name:/Family Mural/i}).click();
  const canvas=p.locator('.mural-canvas');await canvas.waitFor();
  await canvas.evaluate(el=>new Promise(resolve=>{if(el.dataset.init)return resolve();const o=new MutationObserver(()=>{if(el.dataset.init){o.disconnect();resolve()}});o.observe(el,{attributes:true})}));
  await p.getByRole('button',{name:'Family art gallery',exact:true}).click();
  const panel=p.locator('.mural-cloud');
  await panel.getByRole('button',{name:'Share my mural'}).waitFor();
  await p.waitForFunction(()=>!document.querySelector('.mural-cloud-actions button')?.disabled);
  return {ctx,p,canvas,panel,errors};
}
async function gallery(d){const tab=d.p.getByRole('button',{name:'Family art gallery',exact:true});if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();}
async function draw(d){const tab=d.p.getByRole('button',{name:'Painting studio',exact:true});if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();await d.canvas.evaluate(el=>{
  const r=el.getBoundingClientRect(), e=(type,x,y)=>el.dispatchEvent(new MouseEvent(type,{clientX:r.left+x*r.width,clientY:r.top+y*r.height,bubbles:true,cancelable:true}));
  e('mousedown',.15,.2);e('mousemove',.7,.7);e('mouseup',.7,.7);
});}
const snapshot=d=>d.canvas.evaluate(el=>el.toDataURL());
const status=async(d,pattern)=>{await gallery(d);await d.panel.getByRole('status').filter({hasText:pattern}).waitFor();};
try{
  browser=await chromium.launch();
  const a=await device({viewport:{width:1440,height:900}},randomUUID(),family,'heritage');
  await status(a,'No shared version yet.');
  await draw(a);const drawingA=await snapshot(a);
  assert.equal(writes,0,'Drawing and local autosave must never publish');
  await gallery(a);await a.panel.getByRole('button',{name:'Share my mural'}).click();
  await status(a,'Shared version');
  assert.equal(shared.get(family).png,drawingA);assert.equal(writes,1);
  const b=await device(devices['Pixel 7'],randomUUID(),family,'paper');
  await status(b,'Shared version');
  const privateB=await snapshot(b);
  assert.notEqual(privateB,drawingA);
  assert.equal(await b.panel.locator('img').getAttribute('src'),drawingA);
  assert.equal(writes,1,'Reading on another device must never publish');
  await b.panel.getByRole('button',{name:'Use on this device'}).click();
  await b.p.waitForFunction(png=>document.querySelector('.mural-canvas').toDataURL()===png,drawingA);
  assert.equal(writes,1,'Loading shared drawing locally must not publish');
  await b.panel.getByRole('button',{name:'Restore previous drawing'}).click();
  await b.p.waitForFunction(png=>document.querySelector('.mural-canvas').toDataURL()===png,privateB);
  await b.panel.getByRole('button',{name:'Restore previous drawing'}).click();
  await b.p.waitForFunction(png=>document.querySelector('.mural-canvas').toDataURL()===png,drawingA);
  await draw(b);const drawingB=await snapshot(b);
  await gallery(b);await b.panel.getByRole('button',{name:'Share my mural'}).click();
  await status(b,'Shared version');
  assert.equal(shared.get(family).png,drawingB);assert.equal(writes,2);
  await draw(a);const privateA=await snapshot(a);
  await gallery(a);await a.panel.getByRole('button',{name:'Share my mural'}).click();
  await status(a,'Another member changed the mural.');
  assert.equal(await snapshot(a),privateA);assert.equal(writes,2);
  assert.equal(await a.panel.locator('img').getAttribute('src'),drawingB);
  const c=await device({viewport:{width:1280,height:800}},randomUUID(),otherFamily,'paper');
  await status(c,'No shared version yet.');
  assert.equal(await c.panel.locator('img').count(),0);
  assert.ok(otherRequests>0);assert.equal(writes,2);
  for(const d of [a,b,c]){
    assert.deepEqual(d.errors,[]);
    assert.equal(await d.p.locator('.app-scroll-region').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
    const axePath=process.env.LEGACYCHAIN_AXE_PATH;
    if(axePath&&existsSync(axePath)){
      await d.p.addScriptTag({path:axePath});
      assert.deepEqual(await d.panel.evaluate(async el=>(await window.axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(node=>node.target)}))),[]);
    }
  }
  await a.panel.evaluate(el=>el.scrollIntoView({block:'center'}));
  await b.panel.evaluate(el=>el.scrollIntoView({block:'start'}));
  await a.p.screenshot({path:join(out,'desktop-conflict.png'),animations:'disabled'});
  await b.p.screenshot({path:join(out,'pixel-shared.png'),animations:'disabled'});
  console.log('PASS two isolated browser contexts, desktop/mobile render, explicit sharing, local recovery, stale version conflict without overwrite, another family has no shared image.');
}finally{await browser?.close();await server.close();}
