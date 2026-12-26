import {createServer} from 'vite'
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
const dir='galerie-vente'
await mkdir(dir,{recursive:true})
// Isolated guest fixture for the paid components. No account or remote services.
const server=await createServer({mode:'demo',plugins:[{
 name:'gallery-fixture',enforce:'pre',transform(code,id){
   if(id.endsWith('/src/lib/store.tsx'))return code.replace('premium: premium || premiumPreview,',"premium: location.search === '?gallery=paid' || premium || premiumPreview,")
 }
}],server:{host:'127.0.0.1',port:5281,open:false}})
await server.listen()
const origin=server.resolvedUrls.local[0]
let browser
try {
 browser=await chromium.launch()
 for(const [width,height,format] of [[430,932,'mobile'],[1024,820,'desktop']]){
 for(const paid of [false,true]){
 await Promise.all(['heritage','paper'].map(async theme=>{
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,locale:'en-US',serviceWorkers:'block'})
 p.setDefaultTimeout(8500)
 p.on('pageerror',e=>console.log(e.message))
 await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort())
 await p.addInitScript(t=>{
   localStorage.setItem('legacychain-onboarding','1')
   localStorage.setItem('legacychain-theme',t)
   localStorage.setItem('legacychain-theme-confirmed','1')
 },theme)
 await p.goto(origin+(paid?'?gallery=paid':''))
 const btn=name=>p.getByRole('button',{name})
 async function shot(id){
   await p.evaluate(()=>document.fonts.ready)
   await p.waitForTimeout(450)
   await p.mouse.move(width-1,1)
   console.log(id,theme,format,(await p.locator('body').innerText()).slice(0,65))
   await p.screenshot({path:dir+'/'+id+'-'+theme+'-'+format+'.png',animations:'disabled',caret:'hide'})
 }
 const guest=btn(/Try the demo without an account/i)
 await guest.waitFor()
 if(!paid)await shot('accueil')
 await guest.click()
 const choice=btn(theme==='paper'?/^Papier/:/^Heritage/)
 await choice.first().waitFor()
 if(!paid)await shot('themes')
 await choice.first().click()
 const menu=btn(/^Menu$/)
 await menu.waitFor()
 await p.waitForTimeout(3300)
 const main=p.locator('.app-scroll-region')
 const views=paid?{arbre:'Family Tree',origines:'Origins',livre:'Book of Life',fresque:'Family Legacy',carte:'Voices of Humanity'}:
   {voix:'Voices of Humanity',famille:'Family Legacy',origines:'Origins',parcours:'Journey',livre:'Book of Life',defis:'Challenges'}
 for(const [id,label] of Object.entries(views)){
   await menu.click()
   const panel=p.locator('div[aria-hidden="false"]').filter({hasText:'Family Legacy'}).first()
   if(id==='voix')await shot('menu')
   await panel.getByRole('button',{name:new RegExp(label,'i')}).first().click()
   await main.evaluate(el=>el.scrollTop=0)
   await p.waitForTimeout(550)
   if(id==='arbre'){
     const canvas=p.getByTestId('tree-pan-canvas')
     await canvas.evaluate((el,n)=>{
       for(let i=0;i<n;i++)el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,ctrlKey:true,deltaY:100}))
     },format==='mobile'?6:4)
     await p.waitForTimeout(250)
     await canvas.evaluate(el=>el.scrollLeft=(el.scrollWidth-el.clientWidth)/2)
   }
   if(id==='fresque')await main.getByRole('button',{name:/Family Mural/i}).click()
   if(id==='carte')await main.locator('svg[aria-label="Voices by country"]').evaluate(el=>el.scrollIntoView({block:'start'}))
   await shot(paid && ['origines','livre'].includes(id)?id+'-premium':id)
 }
 await p.close()
 }))
 }
 }
}finally{await browser?.close();await server.close()}
