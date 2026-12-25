import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { preview } from 'vite';

const origin = 'http://127.0.0.1:4258';
const server = await preview({ preview: { host:'127.0.0.1', port:4258, strictPort:true } });
const browser = await chromium.launch();
try {
  for (const verified of [false, true]) {
    const context = await browser.newContext({ ...devices['Pixel 7'], locale:'en-US', serviceWorkers:'block' });
    const report = { id:'00000000-0000-4000-8000-000000000001', status:'new', created_at:new Date().toISOString(), category:'data', severity:'high' };
    const errors = [], calls = [];
    const replies = [];
    let replyMode = 'live', contactEmail = 'qa@example.invalid', replyStatus = 200;
    const pendingReply = Promise.withResolvers();
    await context.routeWebSocket('**/*',socket=>socket.close());
    await context.route('**/*', async route=>{
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin) {
        if (url.pathname === '/auth/v1/authorize') return route.fulfill({contentType:'text/html',body:'Fixture'});
        return route.fulfill({status:204});
      }
      if (!url.pathname.startsWith('/api/')) return req.headers().authorization ? route.abort() : route.continue();
      if (url.searchParams.get('action') !== 'support') return route.fulfill({json:{families:[],messages:[],active:false,total:0,last24h:0,last30d:0,uniqueLast30d:0}});
      calls.push(req.method());
      if (!req.headers().authorization?.endsWith('.fixture')) errors.push('Missing fixture session');
      if (req.method()==='GET') return route.fulfill({json:{reports:url.searchParams.get('status')===report.status?[report]:[],hasMore:false}});
      const body = req.postDataJSON();
      if (body.id!==report.id) errors.push('Wrong reference');
      if (!body.expectedStatus) return route.fulfill({json:{report}});
      if (body.expectedStatus!==report.status) errors.push('Wrong status');
      if (req.method()==='POST' && Object.hasOwn(body,'reply')) {
        if (report.status!=='reviewing' || url.pathname!=='/api/admin-premium-preview' || url.search!=='?action=support') errors.push('Invalid reply request');
        replies.push(body);
        if (replyStatus===200) {
          const resume=Promise.withResolvers();
          pendingReply.resolve(resume.resolve);
          await resume.promise;
          return route.fulfill({json:{ok:true}});
        }
        return route.fulfill({status:replyStatus,json:{error:'Fixture'}});
      }
      if (req.method()==='POST') return route.fulfill({json:{description:'Private fixture text',contactEmail,replyMode,language:'fr'}});
      report.status=body.status;
      return route.fulfill({json:{ok:true}});
    });
    const page=await context.newPage();
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(9500);
    await page.addInitScript(()=>localStorage.setItem('legacychain-onboarding','1'));
    await page.goto(origin);
    await page.getByRole('button',{name:'Continue with Google',exact:true}).click();
    await page.waitForURL(url=>url.pathname==='/auth/v1/authorize');
    const key='sb-'+new URL(page.url()).hostname.split('.')[0]+'-auth-token';
    const exp=Math.floor(Date.now()/1000)+3600;
    const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
    const id='00000000-0000-4000-8000-000000000002';
    const session={access_token:encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp})+'.fixture',
      expires_at:exp,refresh_token:'fixture',token_type:'bearer',
      user:{id,email:'mascarl3131@gmail.com',email_confirmed_at:verified?new Date().toISOString():null,aud:'authenticated',app_metadata:{},user_metadata:{}}};
    await page.addInitScript(({key,session,origin})=>{
      if(location.origin===origin) localStorage.setItem(key,JSON.stringify(session));
    },{key,session,origin});
    await page.goto(origin+'/admin');
    const inbox=page.locator('section').filter({hasText:'Support client'});
    if (!verified) {
      await page.getByText(session.user.email,{exact:true}).first().waitFor();
      assert.equal(await inbox.count(),0);
      assert.deepEqual(calls,[]);
    } else {
      await inbox.getByText('Ouvrir').click();
      await inbox.getByText(/Consulter/).waitFor();
      const contact=inbox.locator('a[href="mailto:qa@example.invalid"]');
      assert.equal(await contact.count(),0);
      await inbox.getByLabel('Référence du signalement').fill(report.id);
      await inbox.getByText('Rechercher').click();
      await inbox.getByText(/Référence trouvée/).waitFor();
      await inbox.getByText(/Consulter/).click();
      await contact.waitFor();
      const editor=inbox.getByRole('textbox',{name:'Votre réponse'});
      const button=name=>inbox.getByRole('button',{name,exact:true});
      const review=button('Vérifier la réponse');
      const confirm=button('Confirmer l’envoi');
      assert.equal(await editor.count(),0);
      await inbox.getByLabel('Statut de la demande').selectOption('reviewing');
      await inbox.getByText('Enregistrer').click();
      await inbox.getByText(/Aucune demande/).waitFor();
      assert.equal(report.status,'reviewing');
      await inbox.getByLabel('Filtrer par statut').selectOption('reviewing');
      await inbox.getByText(/Consulter/).click();
      await contact.waitFor();
      assert.deepEqual(calls,['GET','POST','POST','PATCH','GET','GET','POST']);
      await editor.waitFor();
      assert.equal(await editor.getAttribute('maxlength'),'3000');
      await editor.fill('   ');
      assert.equal(await review.isDisabled(),true);
      const draft='  Bonjour,\nVoici <b>votre réponse</b>.  ';
      await editor.fill(draft);
      await review.click();
      await inbox.getByText('Destinataire · '+contactEmail).waitFor();
      assert.equal(await inbox.locator('p').filter({hasText:'Bonjour'}).textContent(),draft.trim());
      await button('Modifier').click();
      assert.equal(await editor.inputValue(),draft);
      assert.deepEqual(replies,[]);
      const reopen=async()=>{
        await inbox.getByText(/Replier/).click();
        await inbox.getByText(/Consulter/).click();
        await inbox.getByText('Private fixture text').waitFor();
      };
      for (const [code, warning] of [[403,/Envoi refusé/],[503,/Vérifiez la configuration/],[409,/Demande modifiée/],[502,/Envoi incertain/],[504,/Envoi incertain/]]) {
        replyStatus=code;
        const count=replies.length;
        await review.click();
        await confirm.click();
        await inbox.getByRole('alert').filter({hasText:warning}).waitFor();
        assert.equal(await editor.inputValue(),draft);
        assert.equal(replies.length,count+1);
        assert.deepEqual(replies.at(-1),{id:report.id,expectedStatus:'reviewing',reply:draft.trim()});
        if (code===409) {
          assert.equal(await review.isDisabled(),true);
          await button('Actualiser').click();
          await inbox.getByText(/Consulter/).click();
          assert.equal(await editor.inputValue(),draft);
        }
        if (code===502 || code===504) {
          assert.equal(await review.count(),0);
          await button('J’ai vérifié, le message n’est pas parti').click();
        }
      }
      replyMode='disabled';
      await reopen();
      await contact.waitFor();
      assert.equal(await editor.count(),0);
      replyMode='test';
      await reopen();
      await inbox.getByText(/Envoi réservé/).waitFor();
      assert.equal(await editor.count(),0);
      contactEmail=null;
      await reopen();
      assert.equal(await editor.count(),0);
      assert.equal(await inbox.locator('a[href^="mailto:"]').count(),0);
      contactEmail=session.user.email;
      await reopen();
      assert.equal(await editor.inputValue(),'');
      await editor.fill('  Test administrateur  ');
      replyStatus=200;
      await review.click();
      await inbox.getByText('Destinataire · '+session.user.email).waitFor();
      await confirm.click();
      await button('Envoi…').waitFor();
      assert.equal(await button('Envoi…').isDisabled(),true);
      assert.equal(await button('Masquer').isDisabled(),true);
      const releaseReply=await pendingReply.promise;
      assert.deepEqual(replies.at(-1),{id:report.id,expectedStatus:'reviewing',reply:'Test administrateur'});
      releaseReply();
      await inbox.getByRole('status').filter({hasText:/Réponse acceptée/}).waitFor();
      assert.equal(await editor.count(),0);
      assert.equal(await confirm.count(),0);
      assert.equal(replies.length,6);
      assert.equal(report.status,'reviewing');
      await reopen();
      assert.equal(await editor.count(),0);
      await inbox.getByText('Masquer').click();
      assert.equal(await inbox.locator('a[href^="mailto:"]').count(),0);
      assert.equal(await page.getByText('Private fixture text').count(),0);
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('Support UI passed with isolated sessions, lookup, status changes, reply confirmation, errors, retry guards and concealment.');
} finally {
  await browser.close();
  server.httpServer.close();
}
