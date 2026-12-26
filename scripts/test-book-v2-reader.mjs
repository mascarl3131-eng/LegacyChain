import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'vite';
import { join } from 'node:path';
import { homedir } from 'node:os';

const origin = 'http://127.0.0.1:4373';
const server = await createServer({
  mode:'demo', cacheDir:'node_modules/.vite-book-v2-qa',
  server:{host:'127.0.0.1',port:4373,strictPort:true,watch:null,hmr:false},
  plugins:[{name:'book-v2-reader-fixture',enforce:'pre',transform(code,id){
    if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,',
      "premium: premium || premiumPreview || new URLSearchParams(location.search).has('book-v2-fixture'),");
  }}]
});
await server.listen();
try {
  const b = await chromium.launch();
  try {
    const p=await b.newPage({viewport:{width:1440,height:900},serviceWorkers:'block',locale:'en-US'});
    p.setDefaultTimeout(15000);
    const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
    const fixture={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:'buyer',exp})+'.fixture',refresh_token:'offline',expires_at:exp,token_type:'bearer',user:{id:'buyer',email:'test@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Reader Fixture'}}};
    let writes=0;
    await p.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname==='/rest/v1/premium_entitlements')return route.fulfill({json:[{status:'active',product_code:'legacychain_lifetime'}]});
      if(u.pathname==='/auth/v1/user')return route.fulfill({json:fixture.user});
      if(u.origin!==origin)return route.abort();
      if(u.pathname==='/api/families')return route.fulfill({json:{families:[{family:{id:'family',name:'Test'},role:'owner'}]}});
      if(u.pathname==='/api/family-books'){
        if(route.request().method()!=='GET'){writes++;return route.fulfill({status:403,json:{error:'test forbids writes'}});}
        return route.fulfill({json:{books:[
          {authorId:'buyer',authorName:'Reader Fixture',data:{'0-0':'Own fixture story'},updatedAt:'2026-01-03T00:00:00Z',canEdit:true},
          {authorId:'sibling',authorName:'Sibling Fixture',data:{'0-0':'Sibling fixture story'},updatedAt:'2026-01-02T00:00:00Z',canEdit:false}
        ]}});
      }
      if(u.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],total:0}});
      return route.continue();
    });
    await p.addInitScript(f=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','en');localStorage.setItem('legacychain-theme','paper');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('sb-preview-auth-token',JSON.stringify(f));},fixture);
    await p.goto(origin+'/?book-v2-fixture=1');
    await p.getByRole('button',{name:'Menu',exact:true}).click();
    await p.locator('.workspace-drawer').getByRole('button',{name:'Book of Life',exact:true}).click();
    await p.getByRole('button',{name:'Sibling Fixture',exact:true}).click();
    const field=p.locator('.book-premium-screen textarea').first();
    assert.equal(await field.inputValue(),'Sibling fixture story');
    assert.notEqual(await field.getAttribute('readonly'),null);
    await p.getByRole('button',{name:'READ',exact:true}).click();
    const reader=p.locator('dialog.book-v2-reader');
    await reader.getByText('Sibling fixture story',{exact:true}).waitFor();
    assert.equal(await reader.getByText('Own fixture story',{exact:true}).count(),0);
    await p.keyboard.press('Escape');
    await reader.waitFor({state:'hidden'});
    assert.equal(writes,0);
    console.log('PASS authorized sibling reader selected story only, no writes.');
  } finally { await b.close(); }

  const d=JSON.parse(readFileSync('src/lib/locales/ar.json','utf8'));
  const mobile = await webkit.launch();
  try {
    const p=await mobile.newPage({...devices['iPhone 15'],locale:'ar',serviceWorkers:'block',reducedMotion:'reduce'});
    p.setDefaultTimeout(15000);
    await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],families:[],total:0}});return r.continue();});
    await p.addInitScript(()=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','ar');localStorage.setItem('legacychain-theme','paper');localStorage.setItem('legacychain-theme-confirmed','1')});
    await p.goto(origin+'/?book-v2-fixture=1');
    await p.getByRole('button',{name:d.guestLogin,exact:true}).click();
    await p.getByRole('button',{name:/^Papier /}).first().click();
    const intro=p.locator('.workspace-intro .workspace-dismiss');if(await intro.isVisible())await intro.click();
    await p.getByRole('button',{name:'Menu',exact:true}).click();
    await p.locator('.workspace-drawer').getByRole('button',{name:d.navBook,exact:true}).click();
    const screen=p.locator('.book-premium-screen');await screen.waitFor();
    assert.equal(await p.locator('html').getAttribute('dir'),'rtl');
    assert.equal(await screen.locator('.book-chapter-button').count(),6);
    await screen.getByRole('button',{name:d.read,exact:true}).click();
    const reader=p.locator('dialog.book-v2-reader');await reader.waitFor();
    assert.match(await reader.locator('.book-v2-reader-empty').textContent(),/\p{Script=Arabic}/u);
    assert.ok(await reader.locator('[data-reader-next] svg').evaluate(e=>e.classList.contains('lucide-chevron-left')));
    const rect=await reader.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=393);
    await p.screenshot({path:join(homedir(),'LegacyChain-QA','book-v2','candidate','iphone-paper-ar-reader.png')});
    await p.keyboard.press('Escape');await reader.waitFor({state:'hidden'});
    console.log('PASS Arabic RTL reader, empty-state localization, no horizontal clipping.');
  } finally { await mobile.close(); }
} finally { await server.close(); }
