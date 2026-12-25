import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium,webkit} from 'playwright';
import {preview} from 'vite';
const origin='http://127.0.0.1:4252';
const files=fs.readdirSync('src/lib/locales').filter(f=>f.endsWith('.json'));
const dictionaries=Object.fromEntries(files.map(f=>[f.slice(0,-5),JSON.parse(fs.readFileSync(path.join('src/lib/locales',f),'utf8'))]));
const localeNames=new Set(Object.keys(dictionaries).filter(l=>l!=='en'));
const assets=fs.readdirSync('dist/assets');
const localeAsset=Object.fromEntries([...localeNames].map(lang=>{
 const f=assets.find(f=>new RegExp('^'+lang+'-[a-zA-Z0-9_-]+\\.js$').test(f));
 assert.ok(f,'Missing compiled locale '+lang);return [lang,'/assets/'+f];
}));
const languageRequests=new Map(Object.entries(localeAsset).map(([l,p])=>[p,l]));
const server=await preview({preview:{host:'127.0.0.1',port:4252,strictPort:true},plugins:[{name:'locale-fixtures',configurePreviewServer(s){s.middlewares.use('/api',(_,r)=>{r.setHeader('Content-Type','application/json');r.end('{}')})}}]});
const languages={en:'en-AU',fr:'fr-FR',es:'es-ES',pt:'pt-BR',de:'de-DE',it:'it-IT',ar:'ar-SA',zh:'zh-CN',ja:'ja-JP',ko:'ko-KR',ru:'ru-RU',hi:'hi-IN',sw:'sw-KE',nl:'nl-NL'};
async function assertLang(page,lang){
 await page.waitForFunction(l=>document.documentElement.lang===l,lang);
 await page.getByRole('button',{name:dictionaries[lang].guestLogin,exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.dir),lang==='ar'?'rtl':'ltr');
}
async function init(context,provided){
 await context.addInitScript(lang=>{
  localStorage.setItem('legacychain-onboarding','1');
  if(lang)localStorage.setItem('legacychain-language',lang);
 },provided);
}
const onlyLocal=r=>new URL(r.request().url()).origin===origin?r.continue():r.abort();
let closed=false;
try{
 const browser=await chromium.launch({args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
  for(const [lang,locale] of Object.entries(languages)){
   const ctx=await browser.newContext({locale,serviceWorkers:'block'});await ctx.route('**/*',onlyLocal);await init(ctx,null);
   const page=await ctx.newPage(), loads=new Set(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const lang=languageRequests.get(new URL(r.url()).pathname);if(lang)loads.add(lang)});
   await page.goto(origin);await assertLang(page,lang);
   assert.deepEqual([...loads],lang==='en'?[]:[lang],lang+' should not fetch unrelated locale modules');
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log('PASS all 14 browser locales, initial dictionary only, labels and RTL.');
  // Reproduce a slow first selection followed by a faster second selection.
  const ctx=await browser.newContext({locale:'en-AU',serviceWorkers:'block'}); await init(ctx,null);await ctx.route('**/*',onlyLocal);
  let release;const hold=new Promise(resolve=>release=resolve);
  let frStartedResolve;const frStarted=new Promise(resolve=>frStartedResolve=resolve);
  await ctx.route('**'+localeAsset.fr,async r=>{frStartedResolve();await hold;await r.continue()});
  await ctx.route('**'+localeAsset.ja,r=>r.abort('failed'));
  const page=await ctx.newPage();await page.goto(origin);await assertLang(page,'en');
  const select=page.locator('.landing-page select');
  await select.selectOption('fr');await Promise.race([frStarted,new Promise((_,reject)=>setTimeout(()=>reject(Error('French chunk never requested')),5000))]);
  await select.selectOption('es');await assertLang(page,'es');release();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.evaluate(()=>document.documentElement.lang),'es');
  assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-language')),'es');
  await select.selectOption('ja');await page.getByText(dictionaries.es.languageLoadError,{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.lang),'es');
  assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-language')),'es');
  await select.selectOption('de');await assertLang(page,'de');
  await ctx.close();
  console.log('PASS slow competing language selection, failure keeps prior locale and next selection succeeds.');
  // The initial preferred locale can be unavailable before the shell has installed.
  const fallback=await browser.newContext({locale:'ja-JP',serviceWorkers:'block'});await init(fallback,'ja');await fallback.route('**/*',onlyLocal);await fallback.route('**'+localeAsset.ja,r=>r.abort('failed'));
  const fb=await fallback.newPage();await fb.goto(origin);await assertLang(fb,'en');await fb.getByText(dictionaries.en.languageLoadError,{exact:true}).waitFor();
  assert.equal(await fb.evaluate(()=>localStorage.getItem('legacychain-language')),'ja');
  await fallback.close();
  console.log('PASS initial failed dictionary uses English without overwriting preference.');

  const safari=await webkit.launch();
  try {
    const ctx=await safari.newContext({locale:'fr-FR',serviceWorkers:'block'});await init(ctx,null);await ctx.route('**/*',onlyLocal);
    const page=await ctx.newPage();await page.goto(origin);await assertLang(page,'fr');
    const select=page.locator('.landing-page select');await select.selectOption('ar');await assertLang(page,'ar');
    await select.selectOption('fr');await assertLang(page,'fr');
    assert.equal(await page.evaluate(()=>localStorage.getItem('legacychain-language')),'fr');await ctx.close();
    console.log('PASS WebKit French to Arabic and back, persisted locale.');
  } finally {await safari.close()}

  // Fully installed public shell: all translation files must be available when server stops.
  const offline=await browser.newContext({locale:'en-AU'});await init(offline,null);await offline.route('**/*',onlyLocal);
  const op=await offline.newPage();await op.goto(origin);await assertLang(op,'en');
  await op.waitForFunction(()=>!!navigator.serviceWorker.controller,{}, {timeout:20000});
  const cached=await op.evaluate(async()=>{const names=await caches.keys();const name=names.find(n=>n.startsWith('legacychain-shell-'));return (await (await caches.open(name)).keys()).map(r=>new URL(r.url).pathname)});
  for(const file of Object.values(localeAsset))assert.ok(cached.includes(file),'Missing locale in public shell '+file);
  await server.close();closed=true;await offline.setOffline(true);
  const os=op.locator('.landing-page select');
  await os.selectOption('fr');await assertLang(op,'fr');
  await os.selectOption('ar');await assertLang(op,'ar');
  await op.reload();await assertLang(op,'ar');
  assert.equal(await op.evaluate(()=>localStorage.getItem('legacychain-language')),'ar');
  await os.selectOption('ja');await assertLang(op,'ja');
  await offline.close();
  console.log('PASS offline cold language switch, all locale modules cached, persisted locale survives reload with server stopped.');
 }finally{await browser.close()}
}finally{if(!closed)await server.close()}
