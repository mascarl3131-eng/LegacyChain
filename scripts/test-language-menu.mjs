import {chromium,webkit,devices} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4279';
const server=await createServer({mode:'demo',server:{host:'127.0.0.1',port:4279,strictPort:true}});await server.listen();
function luminance(rgb){const n=rgb.match(/[\d.]+/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*n[0]+.7152*n[1]+.0722*n[2]}
try{
 for(const c of [{engine:chromium,name:'desktop-Heritage',theme:'heritage',device:{viewport:{width:1440,height:900}}},{engine:chromium,name:'desktop-Papier',theme:'paper',device:{viewport:{width:1440,height:900}}},{engine:webkit,name:'iPhone-Heritage',theme:'heritage',device:devices['iPhone 15']},{engine:webkit,name:'iPhone-Papier',theme:'paper',device:devices['iPhone 15']}]) {
 const b=await c.engine.launch();
 try{
 const p=await b.newPage({...c.device,locale:'en-US'});
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({json:{messages:[],countries:[],years:[],total:0}});return r.continue();});
 await p.addInitScript(theme=>{localStorage.setItem('legacychain-language','en');localStorage.setItem('legacychain-theme',theme);localStorage.setItem('legacychain-theme-confirmed','1')},c.theme);
 await p.goto(origin);
 const inspect=async(select,name)=>{
   await select.waitFor();const styles=await select.evaluate(el=>[el,...el.options].map(x=>({color:getComputedStyle(x).color,bg:getComputedStyle(x).backgroundColor,scheme:getComputedStyle(x).colorScheme})));
   assert.equal(styles.length,15);
   for(const v of styles){const a=luminance(v.color),b=luminance(v.bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,name+JSON.stringify(v));assert.equal(v.scheme,c.theme==='paper'?'light':'dark');}
   for(const v of styles.slice(1)){assert.equal(v.bg,c.theme==='paper'?'rgb(255, 253, 249)':'rgb(17, 34, 56)',name+JSON.stringify(v));}
 };
 await inspect(p.locator('.welcome-language select'),'onboarding');
 await p.locator('.welcome-skip').click();await inspect(p.locator('.folio select'),'landing');
 await p.getByRole('button',{name:'Try the demo without an account',exact:true}).click();await p.getByRole('button',{name:c.theme==='paper'?/^Papier /:/^Heritage /}).first().click();await p.getByRole('button',{name:'Menu',exact:true}).click();const select=p.locator('.workspace-drawer select.language-select');await inspect(select,'drawer');await select.selectOption('fr');await p.waitForFunction(()=>document.querySelector('.workspace-drawer select.language-select')?.value==='fr'&&document.documentElement.lang==='fr');console.log('PASS',c.name,'14 options contrasted at each entry point, language changes.');
 }finally{await b.close();}
 }
}finally{await server.close()}
