import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, webkit, devices } from 'playwright';
import { preview } from 'vite';

const docs = ['privacy','terms','cookies','data-deletion','refund'].map(name=>'/legal/'+name+'.html');
docs.push('/support.html');
const sitemap = await readFile('dist/sitemap.xml','utf8');
const manifest = JSON.parse(await readFile('dist/manifest.webmanifest','utf8'));
assert.equal(manifest.start_url,'/');
for (const path of ['/',...docs]) assert.ok(sitemap.includes('<loc>https://thechainlegacy.com'+path+'</loc>'));
for (const icon of manifest.icons) {
  const bytes = await readFile('dist'+icon.src);
  if (icon.type==='image/png') assert.equal(bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20),icon.sizes);
}
const origin='http://127.0.0.1:4243';
const server=await preview({preview:{host:'127.0.0.1',port:4243,strictPort:true}});
try {
  for(const [engine,device,locale] of [[chromium,'Pixel 7','en-US'],[webkit,'iPhone 15','fr-FR']]){
    const browser=await engine.launch();
    try {
      const page=await browser.newPage({...devices[device],locale,serviceWorkers:'block'});
      page.setDefaultTimeout(12000);
      const problems=[];
      const visits=[];
      await page.addInitScript(()=>Object.defineProperty(navigator,'sendBeacon',{value:undefined}));
      page.on('pageerror',e=>problems.push(e.message));
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/api/admin-premium-preview' && route.request().method()==='POST') visits.push(route.request().postDataJSON());
        if(url.pathname.includes('checkout')) problems.push('Unexpected checkout');
        if(url.pathname.startsWith('/api/'))return route.fulfill({json:{messages:[],countries:[],years:[],total:0}});
        return route.continue();
      });
      await page.addInitScript(()=>localStorage.setItem('legacychain-onboarding','1'));
      // Finish the landing request before WebKit tears down this document.
      const openLanding=async (url=origin)=>{
        const [stats]=await Promise.all([
          page.waitForResponse(origin+'/api/admin-premium-preview?action=landingStats'),
          page.goto(url),
        ]);
        assert.equal(stats.status(),200);
        await stats.finished();
      };
      await openLanding();
      await page.locator('footer a').first().waitFor();
      const links=await page.locator('footer a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
      assert.deepEqual(links,docs);
      const schema=JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
      assert.equal(schema.offers.price,'9.99');
      assert.equal(schema.offers.priceCurrency,'EUR');
      for(const selector of ['link[rel="apple-touch-icon"]','meta[property="og:image"]','meta[name="twitter:image"]']){
        const path=await page.locator(selector).getAttribute(selector.startsWith('link')?'href':'content');
        assert.ok(manifest.icons.some(icon=>icon.src===new URL(path,origin).pathname));
      }
      for(const path of docs){
        const response=await page.goto(origin+path);
        assert.equal(response.status(),200);
        await page.locator('main h1').waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,path);
        assert.equal(await page.locator('a[href="/"]').count(),1);
      }
      assert.equal(visits.length,0);
      await page.goto(origin+'/legal/cookies.html');
      const choice=page.locator('#visit-choice');
      assert.equal(await choice.isChecked(),false);
      await choice.check();
      await page.reload();
      assert.ok(await choice.isChecked());
      await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/admin-premium-preview'),openLanding(origin+'/?src=qa')]);
      assert.deepEqual(visits,[{action:'trackVisit',path:'/',source:'qa',referrer:''}]);
      await page.goto(origin+'/legal/cookies.html');
      await choice.uncheck();
      await openLanding();
      await page.getByRole('button',{name:/Try the demo without an account|Essayer la démo sans compte/i}).tap();
      assert.equal(visits.length,1);
      await page.getByRole('button',{name:/^Heritage /}).tap();
      await page.getByRole('button',{name:'Menu',exact:true}).tap();
      await page.locator('div[aria-hidden="false"]').getByRole('button',{name:/UNLOCK PREMIUM|DÉBLOQUER PREMIUM/i}).tap();
      const offer=page.locator('dialog[aria-labelledby="upgrade-title"]');
      await offer.waitFor();
      const price=(await offer.locator('bdi').textContent()).replace(/\s/g,'');
      assert.equal(price,locale==='fr-FR'?'9,99€':'€9.99');
      assert.equal(await offer.locator('a[href="/legal/refund.html"]').count(),1);
      assert.equal(await offer.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
      await offer.getByRole('button',{name:/Close|Fermer/i}).tap();
      await offer.waitFor({state:'hidden'});
      assert.deepEqual(problems,[]);
      console.log(device,locale,'launch checks passed: legal links, price, metadata, installation icons, guest offer without purchase.');
    } finally {await browser.close();}
  }
} finally {await server.close();}
