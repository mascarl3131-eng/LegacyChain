import { preview } from 'vite'
import { spawn } from 'node:child_process'
const port = 4181
const server = await preview({
  preview: { host: '127.0.0.1', port, strictPort: true },
  plugins: [{ name: 'local-fixtures', configurePreviewServer(s) {
    s.middlewares.use('/api', (_, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.end('{}')
    })
  }}]
})
try {
  await Promise.all(['language-detection-test','smoke-test','test-tree-pan','test-humanity','test-bug-report'].map(async name => {
    const child = spawn(process.execPath, ['scripts/'+name+'.mjs'], {
      stdio: 'inherit', env: {...process.env, LEGACYCHAIN_URL:'http://127.0.0.1:'+port}
    })
    const code = await new Promise(resolve => child.once('exit',resolve))
    console.log(name,code)
    if(code !== 0) process.exitCode=1
  }))
} finally {await server.close()}
