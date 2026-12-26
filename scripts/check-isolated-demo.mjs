import { preview } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const dir = resolve(process.env.LEGACYCHAIN_DEMO_DIR || 'dist-demo')
const server = await preview({build:{outDir:dir},preview:{port:4197,strictPort:true,host:'127.0.0.1'}})
const origin = 'http://127.0.0.1:4197'
const browser = await chromium.launch()
try {
 for (const width of [375,1366]) {
  const page = await browser.newPage({locale:'fr-FR',viewport:{width,height:850}})
  const errors=[]
  page.setDefaultTimeout(7000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin===origin && !u.pathname.startsWith('/api/')) return r.continue()
   errors.push(u.pathname)
   return r.abort()
  })
  await page.goto(origin)
  await page.getByRole('button',{name:/Passer/i}).click()
  await page.getByText(/Accès invité uniquement/).waitFor()
  assert.equal(await page.getByRole('button',{name:/Google/i}).count(),0)
  if (process.env.LEGACYCHAIN_QA_DIR) await page.screenshot({path:resolve(process.env.LEGACYCHAIN_QA_DIR, 'demo-'+width+'.png')})
  await page.getByText(/Essayer la démo sans compte/).click()
  await page.getByRole('button',{name:/Heritage/}).click()
  await page.locator('.app-scroll-region textarea').first().waitFor()
  await page.getByRole('button',{name:'Menu',exact:true}).click()
  await page.locator('div[aria-hidden="false"]').getByRole('button',{name:/Arbre généalogique/i}).click()
  await page.getByTestId('tree-pan-canvas').waitFor()
  assert.deepEqual(errors,[])
  console.log(width, 'Guest and tree OK without any API request')
  await page.close()
 }
} finally {await browser.close();await server.close()}
