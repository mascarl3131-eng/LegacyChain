import { _electron } from 'playwright'
import { preview } from 'vite'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
const qa = join(homedir(), 'LegacyChain-QA')
const url = 'http://127.0.0.1:4193'
const server = await preview({preview:{host:'127.0.0.1',port:4193,strictPort:true}})
let app
const source=process.argv.includes('--source')
try {
  app = await _electron.launch({
    ...(source ? {} : {executablePath:join(qa,'windows','win-unpacked','LegacyChain.exe')}),
    args:['--headless','--user-data-dir='+join(qa,'electron-profile-'+randomUUID()),'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',...(source?[resolve('electron/main.cjs')]:[])],
    env:{...process.env,LEGACYCHAIN_ELECTRON_URL:url},
    timeout:18000
  })
  const page=await app.firstWindow({timeout:12000})
  await page.locator('.landing-page').waitFor({timeout:18000})
  if (new URL(page.url()).origin !== url) throw Error('Wrong origin')
  await page.locator('.entry button').last().click()
  await page.getByRole('button',{name:/Heritage/i}).first().click()
  await page.locator('.app-scroll-region h1, .app-scroll-region h2, .app-scroll-region textarea').first().waitFor({timeout:8000})
  const prefs=await app.evaluate(({BrowserWindow})=>{
    const settings=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()
    return [settings.contextIsolation,settings.sandbox,settings.nodeIntegration]
  })
  if(JSON.stringify(prefs)!=='[true,true,false]') throw Error('Unexpected desktop renderer settings')
  console.log(source?'Windows source':'Windows unpacked app','passed on local preview with isolated renderer')
} finally {
  await app?.close()
  await server.close()
}
