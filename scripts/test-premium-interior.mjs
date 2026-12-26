import assert from 'node:assert/strict';
import {chromium,webkit,devices} from 'playwright';
import {preview} from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const origin='http://127.0.0.1:4248', output=process.env.PREMIUM_INTERIOR_SCREENSHOTS, tag=process.argv[2]||'internal-candidate';
if(output)fs.mkdirSync(output,{recursive:true});
const server=await preview({preview:{host:'127.0.0.1',port:4248,strictPort:true}});
const cases=[{engine:chromium,name:'pixel-heritage',device:devices['Pixel 7'],theme:'heritage'},{engine:webkit,name:'iphone-paper',device:devices['iPhone 15'],theme:'paper'},{engine:chromium,name:'desktop-heritage',device:{viewport:{width:1280,height:850}},theme:'heritage'}];
const enc=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
const exp=Math.floor(Date.now()/1000)+3600;
const fixture={access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:'buyer',exp})+'.fixture',refresh_token:'offline',expires_at:exp,token_type:'bearer',user:{id:'buyer',email:'test@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Ada Test'}}};
async function route(r) {
 const u=new URL(r.request().url()), p=u.pathname;
 if(p==='/rest/v1/premium_entitlements')return r.fulfill({json:[{status:'active',product_code:'legacychain_lifetime'}]});
 if(p==='/auth/v1/user')return r.fulfill({json:fixture.user});
 if(p==='/auth/v1/authorize')return r.fulfill({contentType:'text/html',body:'fixture'});
 if(p==='/api/families')return r.fulfill({json:{families:[]}});
 if(p==='/api/humanity-messages')return r.fulfill({json:{messages:[],countries:[],years:[],total:0,countryCounts:{}}});
 if(p.startsWith('/api/'))return r.fulfill({json:{messages:[],books:[]}});
 if(u.origin!==origin)return r.fulfill({status:204});
 return r.continue();
}
try{
 for(const c of cases){
  const browser=await c.engine.launch();
  try{
   const ctx=await browser.newContext({...c.device,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});await ctx.route('**/*',route);
   await ctx.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1')},c.theme);
   const p=await ctx.newPage(), errors=[];p.on('pageerror',e=>errors.push(e.message));
   const screen=async name=>{if(output)await p.screenshot({path:path.join(output,tag+'-'+c.name+'-'+name+'.png'),animations:'disabled'});};
   const menu=()=>p.getByRole('button',{name:'Menu',exact:true});
   const navigate=async name=>{await menu().click();await p.locator('div[aria-hidden="false"]').getByRole('button',{name}).click()};
   await p.goto(origin);await p.getByRole('button',{name:'Try the demo without an account',exact:true}).click(); await p.getByRole('button',{name:c.theme==='paper'?/^Papier |^Paper /:/^Heritage /}).first().click();
   await menu().waitFor();await navigate('Family Tree');await p.getByTestId('tree-pan-canvas').waitFor();assert.equal(await p.locator('.install-app-prompt').count(),0);await screen('tree');
   const metrics=await p.getByTestId('tree-pan-canvas').evaluate(e=>({scrollW:e.scrollWidth,clientW:e.clientWidth,scrollerHeight:e.clientHeight,controls:[...document.querySelectorAll('.desktop-zoom-controls button,.tree-zoom-controls button')].map(b=>({label:b.getAttribute('aria-label'),visible:!!b.getClientRects().length,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height})),searchLabel:document.querySelector('.family-tree-screen input[type=search]')?.getAttribute('aria-label')}));
   console.log(JSON.stringify({case:c.name,tree:metrics})); if(c.name.startsWith('desktop'))assert.ok(metrics.clientW>=720,'Desktop tree should use its available width');
   if(tag.includes('candidate')){
    const toolbar=p.getByRole('group',{name:'Tree controls'});
    await toolbar.waitFor();const zoom=toolbar.getByRole('button',{name:'Zoom in'});const bounds=await zoom.boundingBox();assert.ok(bounds.width>=44&&bounds.height>=44);
    const w0=await p.getByTestId('tree-pan-canvas').evaluate(e=>e.firstElementChild.getBoundingClientRect().width);
    await zoom.click();await p.waitForFunction(w=>document.querySelector('[data-testid="tree-pan-canvas"]').firstElementChild.getBoundingClientRect().width>w,w0);
    await toolbar.getByRole('button',{name:'Reset'}).click(); await toolbar.getByRole('button',{name:'Zoom out'}).click(); await p.waitForFunction(w=>document.querySelector('[data-testid=tree-pan-canvas]').firstElementChild.getBoundingClientRect().width < w,w0); await toolbar.getByRole('button',{name:'Reset'}).click();
    const search=p.getByRole('searchbox',{name:'Search a family member'});await search.fill('zzzxxy-no-person');await p.getByRole('status').filter({hasText:/No member matches/}).waitFor();
    await search.fill('Robert');const match=p.getByRole('button',{name:/Robert Doe/}).first();await match.waitFor();await p.waitForFunction(()=>{const canvas=document.querySelector('[data-testid=tree-pan-canvas]');const card=canvas.querySelector('button[aria-label^=Robert]');if(!card)return false;const a=canvas.getBoundingClientRect(),b=card.getBoundingClientRect();return b.left>=a.left-1&&b.right<=a.right+1&&b.top>=a.top-1&&b.bottom<=a.bottom+1});await search.fill('');
    await p.getByRole('button',{name:/Robert Doe/}).first().click();await p.getByLabel('FIRST NAME',{exact:true}).waitFor();
    assert.equal(await p.getByLabel('FIRST NAME',{exact:true}).inputValue(),'Robert');await p.keyboard.press('Escape');
   }
   await navigate('Book of Life');await p.getByRole('button',{name:/UNLOCK PREMIUM/i}).waitFor();await screen('book-locked');
   assert.equal(await p.locator('.app-scroll-region textarea').count(),0);
   await ctx.close();
   // A separate, entirely synthetic session: paid entitlement is a browser fixture only.
   const premium=await browser.newContext({...c.device,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});await premium.route('**/*',route);
   await premium.addInitScript(theme=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1')}, c.theme);
   const book=await premium.newPage();book.on('pageerror',e=>errors.push(e.message));
   await book.goto(origin);const [authRequest]=await Promise.all([book.waitForRequest(r=>new URL(r.url()).pathname==='/auth/v1/authorize'), book.getByRole('button',{name:'Continue with Google',exact:true}).click()]);await book.waitForURL(authRequest.url()); const key='sb-'+new URL(authRequest.url()).hostname.split('.')[0]+'-auth-token';await premium.addInitScript(({key,fixture})=>{localStorage.setItem(key,JSON.stringify(fixture))},{key,fixture});await book.goto(origin);
   await book.locator('span[aria-label="Premium"]').waitFor();await book.getByRole('button',{name:'Menu',exact:true}).click();await book.locator('div[aria-hidden="false"]').getByRole('button',{name:'Book of Life'}).click();
   const field=book.locator('.app-scroll-region textarea:visible').first();await field.waitFor();assert.equal(await book.locator('.install-app-prompt').count(),0);if(output)await book.screenshot({path:path.join(output,tag+'-'+c.name+'-book-editor.png'),animations:'disabled'});
   if(tag.includes('candidate')){
     const chapters=book.getByRole('group',{name:'Chapters'});
     await chapters.waitFor();const buttons=chapters.getByRole('button');assert.ok(await buttons.count()>1);
     const b=await buttons.first().boundingBox();assert.ok(b.width>=44&&b.height>=44);
     assert.equal(await book.locator('.app-scroll-region textarea').count(),3); const contrast=await buttons.first().evaluate(el=>{const fg=getComputedStyle(el.querySelector('span')).color,bg=getComputedStyle(el).backgroundColor;const l=c=>c.match(/[0-9.]+/g).slice(0,3).reduce((sum,x,i)=>{const v=Number(x)/255;return sum+(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]},0);return (Math.max(l(fg),l(bg))+.05)/(Math.min(l(fg),l(bg))+.05)});assert.ok(contrast>=4.5,'Active chapter contrast '+contrast); await field.fill('A fictional memory for the interface test.');await book.getByRole('progressbar',{name:'BOOK PROGRESS'}).waitFor();assert.equal(await book.getByRole('progressbar',{name:'BOOK PROGRESS'}).getAttribute('aria-valuenow'),'6');
     await buttons.nth(1).click();await buttons.first().click();assert.equal(await field.inputValue(),'A fictional memory for the interface test.');
     assert.equal(await buttons.first().getAttribute('aria-current'),'step');
   }
   assert.deepEqual(errors,[]);console.log('PASS',c.name,'zoom, search centering, lock gate, chapter controls, contrast, drafting, no overlay');await premium.close();
  }finally{await browser.close()}
 }
}finally{await server.close()}
