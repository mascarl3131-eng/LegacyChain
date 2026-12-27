import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {mkdirSync} from 'node:fs';
const origin='http://127.0.0.1:4381',family=randomUUID(),otherFamily=randomUUID(),author=randomUUID(),relative=randomUUID(),outsider=randomUUID(),freeId=randomUUID();
const out=join(homedir(),'LegacyChain-QA','mural-studio','gallery');mkdirSync(out,{recursive:true});
const server=await createServer({mode:'demo',cacheDir:'node_modules/.vite-artworks-qa',
 server:{host:'127.0.0.1',port:4381,strictPort:true,watch:null,hmr:false},
 plugins:[{name:'artwork-premium-fixture',enforce:'pre',transform(code,id){if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,','premium: session?.user.id !== '+JSON.stringify(freeId)+',')}}]});
await server.listen();
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const rows=[];let writes=0,likes=0,imageReads=0;
async function device(engine,device,id,familyId,theme,name,isPremium=true){
 const browser=await engine.launch(),context=await browser.newContext({...device,serviceWorkers:'block',locale:'en-US',reducedMotion:'reduce'});
 const exp=Math.floor(Date.now()/1000)+3600;
 const fixture={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp})+'.fixture',refresh_token:'offline',expires_at:exp,token_type:'bearer',user:{id,email:'qa@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:name}}};
 await context.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.pathname==='/rest/v1/premium_entitlements')return r.fulfill({json:isPremium?[{status:'active',product_code:'legacychain_lifetime'}]:[]});
  if(u.pathname==='/auth/v1/user')return r.fulfill({json:fixture.user});
  if(u.origin!==origin)return r.abort();
  if(u.pathname==='/api/families')return r.fulfill({json:{families:[{family:{id:familyId,name:'Fixture Family'},role:'member'}]}});
  if(u.pathname==='/api/family-books'&&u.searchParams.get('resource')==='mural')return r.fulfill({json:{mural:null}});
  if(u.pathname==='/api/family-books'&&u.searchParams.get('resource')==='artworks'){
   assert.equal(req.headers().authorization,'Bearer '+fixture.access_token);
   const body=req.method()==='GET'?null:req.postDataJSON(),f=body?.familyId??u.searchParams.get('familyId');
   if(f!==familyId)return r.fulfill({status:403,json:{error:'Forbidden'}});
   const aid=body?.artworkId??u.searchParams.get('artworkId'),a=rows.find(x=>x.familyId===f&&x.id===aid);
   if(req.method()==='GET'&&!aid)return r.fulfill({json:{artworks:rows.filter(x=>x.familyId===f).map(x=>({id:x.id,title:x.title,authorName:x.authorName,createdAt:x.createdAt,own:x.author===id,likes:x.likes.size,liked:x.likes.has(id)})).reverse(),hasMore:false}});
   if(req.method()==='GET'){if(!a)return r.fulfill({status:404,json:{error:'Not found'}});imageReads++;return r.fulfill({json:{png:a.png}});}
   if(req.method()==='POST'){assert.ok(body.png.startsWith('data:image/png;base64,iVBORw0KGgo'));const id2=randomUUID();rows.push({id:id2,familyId:f,author:id,authorName:name,title:body.title,png:body.png,createdAt:new Date().toISOString(),likes:new Set()});writes++;return r.fulfill({status:201,json:{id:id2}});}
   if(!a)return r.fulfill({status:404,json:{error:'Not found'}});
   if(req.method()==='PUT'){if(body.liked)a.likes.add(id);else a.likes.delete(id);likes++;return r.fulfill({json:{likes:a.likes.size,liked:body.liked}})}
   if(req.method()==='DELETE'){if(a.author!==id)return r.fulfill({status:403,json:{error:'Forbidden'}});rows.splice(rows.indexOf(a),1);return r.fulfill({json:{ok:true}})}
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});
  return r.continue();
 });
 await context.addInitScript(({fixture,theme})=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','en');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1');localStorage.setItem('sb-preview-auth-token',JSON.stringify(fixture));},{fixture,theme});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 page.setDefaultTimeout(18000);await page.goto(origin);
 await page.getByRole('button',{name:'Menu',exact:true}).click();await page.locator('.workspace-drawer').getByRole('button',{name:'Family Legacy',exact:true}).click();
 await page.locator('.app-scroll-region').getByRole('button',{name:/Family Mural/i}).click();
 if(isPremium)await page.locator('.mural-canvas[data-ready="1"]').waitFor();else await page.getByRole('button',{name:'Premium to add artwork'}).waitFor();
 return {browser,context,page,errors,canvas:page.locator('.mural-canvas')};
}
async function stroke(d,points){
 await d.canvas.evaluate((el,pts)=>{const r=el.getBoundingClientRect();const send=(type,p)=>el.dispatchEvent(new MouseEvent(type,{clientX:r.left+p[0]*r.width,clientY:r.top+p[1]*r.height,bubbles:true,cancelable:true}));send('mousedown',pts[0]);for(const p of pts.slice(1))send('mousemove',p);send('mouseup',pts.at(-1));},points);
}
const sessions=[];
try{
 const a=await device(chromium,{viewport:{width:1440,height:900}},author,family,'heritage','Camille (test)');sessions.push(a);
 const initial=await a.canvas.evaluate(el=>el.toDataURL());
 await a.page.getByRole('slider',{name:/Size/}).fill('25');
 await a.page.getByRole('button',{name:'#FFB347',exact:true}).click();
 await stroke(a,[[.46,.8],[.49,.64],[.5,.45],[.49,.2]]);
 await stroke(a,[[.5,.49],[.36,.34],[.26,.32]]);
 await stroke(a,[[.5,.43],[.64,.31],[.74,.27]]);
 await a.page.getByRole('slider',{name:/Size/}).fill('56');
 await a.page.getByRole('button',{name:'#5AA897',exact:true}).click();
 for(const pt of [[.26,.32],[.32,.28],[.38,.24],[.48,.19],[.55,.21],[.64,.26],[.74,.27],[.68,.38],[.59,.4],[.39,.42],[.31,.39]])await stroke(a,[pt]);
 const artwork=await a.canvas.evaluate(el=>el.toDataURL());assert.notEqual(artwork,initial);assert.equal(writes,0);
 await a.page.getByRole('button',{name:'Expand studio'}).click();await a.page.locator('.mural-expanded:modal').waitFor();
 await a.page.screenshot({path:join(out,'heritage-studio-expanded.png'),animations:'disabled'});
 await a.page.keyboard.press('Escape');assert.equal(await a.page.locator('.mural-expanded').count(),0);
 await a.page.locator('.app-scroll-region').evaluate(el=>el.scrollTop=0);await a.page.screenshot({path:join(out,'heritage-studio.png'),animations:'disabled'});
 await a.page.getByRole('button',{name:'Family art gallery',exact:true}).click();
 await a.page.getByText('No artwork yet. Add the first drawing.').waitFor();
 await a.page.getByRole('button',{name:'Share my canvas'}).click();await a.page.getByRole('textbox',{name:'Artwork title'}).fill('A tree for tomorrow (test)');
 await a.page.getByRole('button',{name:'Share with family',exact:true}).click();await a.page.getByRole('heading',{name:'A tree for tomorrow (test)'}).waitFor();
 await a.page.locator('.artwork-preview img').waitFor();assert.equal(writes,1);assert.equal(rows[0].author,author);
 const b=await device(webkit,devices['iPhone 15'],relative,family,'paper','Alex (test)');sessions.push(b);
 await b.page.screenshot({path:join(out,'paper-studio-mobile.png'),animations:'disabled'});
 await b.page.getByRole('button',{name:'Family art gallery',exact:true}).click();
 await b.page.getByRole('heading',{name:'A tree for tomorrow (test)'}).waitFor();
 await b.page.getByRole('button',{name:'Like',exact:true}).click();
 await b.page.getByRole('button',{name:'Unlike',exact:true}).waitFor();assert.equal(likes,1);assert.equal(rows[0].likes.size,1);
 assert.equal(await b.page.locator('.artwork-delete').count(),0);
 const artwork2=await b.page.evaluate(()=>{const c=document.createElement('canvas');c.width=1000;c.height=700;const x=c.getContext('2d');x.fillStyle='#eacfa2';x.fillRect(0,0,1000,700);x.fillStyle='#c76f59';x.beginPath();x.arc(690,220,110,0,Math.PI*2);x.fill();for(const [color,points] of [['#9ca79a',[[0,540],[210,230],[390,440],[570,180],[1000,540]]],['#486b65',[[0,590],[240,360],[410,510],[700,340],[1000,580]]],['#244d48',[[0,620],[220,505],[490,590],[780,470],[1000,590]]]]){x.fillStyle=color;x.beginPath();x.moveTo(points[0][0],points[0][1]);for(const pt of points.slice(1))x.lineTo(pt[0],pt[1]);x.lineTo(1000,700);x.lineTo(0,700);x.closePath();x.fill();}return c.toDataURL();});
 await b.page.getByLabel('Upload drawing',{exact:true}).setInputFiles({name:'fixture-drawing.png',mimeType:'image/png',buffer:Buffer.from(artwork2.split(',')[1],'base64')});
 await b.page.getByRole('textbox',{name:'Artwork title'}).fill('Mountain sunset (test)');
 await b.page.getByRole('button',{name:'Share with family',exact:true}).click();await b.page.getByRole('heading',{name:'Mountain sunset (test)'}).waitFor();
 assert.equal(writes,2);
 await b.page.locator('.artwork-preview img').first().waitFor();await b.page.locator('.app-scroll-region').evaluate(el=>el.scrollTop=0);await b.page.screenshot({path:join(out,'paper-gallery-mobile.png'),animations:'disabled'});
 await a.page.getByRole('button',{name:'Refresh',exact:true}).first().click();await a.page.getByRole('heading',{name:'Mountain sunset (test)'}).waitFor();
 await a.page.locator('.artwork-preview img').first().waitFor();await a.page.screenshot({path:join(out,'heritage-gallery.png'),animations:'disabled'});
 const free=await device(chromium,{viewport:{width:1280,height:800}},freeId,family,'paper','Free member (test)',false);sessions.push(free);
 await free.page.getByRole('heading',{name:'A tree for tomorrow (test)'}).waitFor();
 assert.equal(await free.page.getByLabel('Upload drawing',{exact:true}).count(),0);
 const freeCard=free.page.locator('.artwork-card').filter({hasText:'A tree for tomorrow (test)'});
 await freeCard.getByRole('button',{name:'Like',exact:true}).click();await freeCard.getByRole('button',{name:'Unlike',exact:true}).waitFor();
 await freeCard.getByRole('button',{name:'Unlike',exact:true}).click();await freeCard.getByRole('button',{name:'Like',exact:true}).waitFor();
 const c=await device(chromium,{viewport:{width:1280,height:800}},outsider,otherFamily,'paper','Outsider (test)');sessions.push(c);
 const readsBefore=imageReads;await c.page.getByRole('button',{name:'Family art gallery',exact:true}).click();await c.page.getByText('No artwork yet. Add the first drawing.').waitFor();
 assert.equal(await c.page.locator('.artwork-card').count(),0);assert.equal(imageReads,readsBefore);
 await b.page.locator('.artwork-card').filter({hasText:'Mountain sunset (test)'}).getByRole('button',{name:'DELETE',exact:true}).click();
 await b.page.getByRole('heading',{name:'Mountain sunset (test)'}).waitFor({state:'hidden'});assert.equal(rows.length,1);
 for(const d of sessions){assert.deepEqual(d.errors,[]);assert.ok(await d.page.locator('.app-scroll-region').evaluate(el=>el.scrollWidth<=el.clientWidth+2));}
 console.log('PASS studio: drawing, stroke width, full screen, unpublished local canvas; gallery: publish, upload, member visibility, like, own deletion, outsider isolation on PC and iPhone.');
}finally{for(const d of sessions)await d.browser.close();await server.close();}
