import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright';
import {createServer} from 'vite';

process.env.VITE_SUPABASE_URL='https://fixture.invalid';
process.env.VITE_SUPABASE_ANON_KEY='local-fixture-not-a-real-key';
const origin='http://127.0.0.1:4264';
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4264,strictPort:true}});
await server.listen();
try{
 const {getDemoMsgs,getDemoHumanity,getChallenges,localizeChallenge,localizeGuestMessages}=await server.ssrLoadModule('/src/lib/data.ts');
 const {loadLanguage}=await server.ssrLoadModule('/src/lib/i18n.ts');
 const {getBookChs}=await server.ssrLoadModule('/src/lib/bookPrompts.ts');
 const locales=['en','fr','es','pt','de','it','ar','zh','ja','ko','ru','hi','sw','nl'];
 const dict=Object.fromEntries(locales.map(l=>[l,JSON.parse(fs.readFileSync('src/lib/locales/'+l+'.json','utf8'))]));
 const base=getChallenges(), demo=getDemoMsgs('en'), voices=getDemoHumanity('en');
 const authored={a:'Tester',y:2026,text:'My personal answer remains exactly this.'};
 const withAnswer={...base[0],ans:[...base[0].ans,authored]};
 const typed={...demo[0],id:'user-created-id',text:'Mon propre souvenir'};
 const edited={...demo[1],text:'Edited guest memory'};
 const custom={id:'custom',q:'My custom question',ans:[authored]};
 for(const lang of locales){
  await loadLanguage(lang);
  const messages=getDemoMsgs(lang), samples=getDemoHumanity(lang), chs=base.map(c=>localizeChallenge(c,lang));
  assert.equal(messages.length,4,lang);assert.equal(samples.length,6,lang);assert.equal(chs.length,5,lang);
  assert.deepEqual(messages.map(m=>m.id),demo.map(m=>m.id));
  assert.deepEqual(messages.map(m=>m.a),demo.map(m=>m.a));
  assert.deepEqual(samples.map(m=>m.c),voices.map(m=>m.c));
  for(let i=0;i<5;i++){
    assert.equal(chs[i].q,dict[lang]['demoQuestion'+(i+1)]);
    if(i<4)assert.equal(chs[i].ans[0].text,dict[lang]['demoAnswer'+(i+1)]);
  }
  if(lang!=='en'){
    assert.ok(messages.every((m,i)=>m.text!==demo[i].text),lang+' family untranslated');
    assert.ok(samples.every((m,i)=>m.text!==voices[i].text),lang+' voices untranslated');
    assert.ok(chs.every((ch,i)=>ch.q!==base[i].q),lang+' questions untranslated');
  }
  assert.deepEqual(localizeChallenge(withAnswer,lang).ans[1],authored);
  assert.deepEqual(localizeChallenge(custom,lang),custom);
  assert.deepEqual(localizeGuestMessages([typed,edited],lang),[typed,edited]);
  assert.deepEqual(localizeGuestMessages(demo,lang),messages);
  assert.equal(getBookChs(lang).flatMap(ch=>ch.fields).length,18,lang);
  assert.ok(getBookChs(lang).flatMap(ch=>ch.fields).every(f=>f.l&&f.p),lang);
 }
 console.log('PASS all 14 locales: 5 questions, 4 example answers, 4 memories, 6 voices, 18 book prompts; user content unchanged.');
 const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext({locale:'en-AU',viewport:{width:1440,height:900},serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],total:0,countries:[],years:[],countryCounts:{}}});return r.continue()});
  await ctx.addInitScript(()=>{localStorage.setItem('legacychain-onboarding','1');localStorage.setItem('legacychain-language','en');localStorage.setItem('legacychain-theme-confirmed','1');localStorage.setItem('legacychain-install-dismissed','1')});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
  await page.getByRole('button',{name:dict.en.guestLogin,exact:true}).click();
  await page.getByRole('button',{name:/^Heritage /}).first().click();
  const intro=page.locator('.workspace-intro');await intro.waitFor();await intro.locator('button').first().click();
  const nav=page.locator('.workspace-sidebar');
  const tab=async (lang,key)=>nav.getByRole('button',{name:dict[lang][key],exact:true}).click();
  const switchLang=async (from,to)=>{
   await nav.getByRole('button',{name:dict[from].settings,exact:true}).click();
   const drawer=page.locator('.workspace-drawer[aria-hidden="false"]');
   await drawer.getByRole('combobox',{name:dict[from].languageLabel}).selectOption(to);
   await page.waitForFunction(l=>document.documentElement.lang===l,to);
   await drawer.getByRole('button',{name:dict[to].close,exact:true}).click();
  };
  await tab('en','navChal');
  await page.getByText(dict.en.demoAnswer1,{exact:true}).waitFor();
  await page.getByRole('button',{name:dict.en.answerLabel,exact:true}).first().click();
  await page.getByRole('textbox',{name:dict.en.answerLabel,exact:true}).fill(authored.text);
  await page.getByRole('button',{name:dict.en.sealLabel,exact:true}).click();
  await switchLang('en','fr');
  await page.getByText(dict.fr.demoAnswer1,{exact:true}).waitFor();
  await page.getByText(authored.text,{exact:true}).waitFor();
  assert.equal(await page.getByText(dict.en.demoAnswer1,{exact:true}).count(),0);
  await tab('fr','navFamilyLegacy');
  await page.getByText(getDemoMsgs('fr')[0].text,{exact:false}).first().waitFor();
  await tab('fr','navHumanity');
  await page.getByText(dict.fr.demoVoice1,{exact:true}).first().waitFor();
  await switchLang('fr','ja');
  await page.getByText(dict.ja.demoVoice1,{exact:true}).first().waitFor();
  await tab('ja','navChal');
  await page.getByText(dict.ja.demoAnswer1,{exact:true}).waitFor();
  await page.getByText(authored.text,{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS live English → French → Japanese switching; typed answer unchanged.');
 }finally{await browser.close()}
}finally{await server.close()}
