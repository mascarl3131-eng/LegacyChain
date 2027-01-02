import path from "path"
import { Buffer } from "node:buffer"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Preview builds can reuse the public client credentials configured for the API.
// Never expose a service key, even if the preview environment is misconfigured.
if (process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview') {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim()
  const key = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim()
  const jwt = key.split('.')
  let anonymous = false
  try {
    anonymous = jwt.length === 3 && JSON.parse(Buffer.from(jwt[1], 'base64url')).role === 'anon'
  } catch {
    throw new Error('Invalid Supabase client token in preview')
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
      !(anonymous || /^sb_publishable_[\w-]+$/.test(key))) {
    throw new Error('Preview requires a public Supabase URL and anonymous key')
  }
  process.env.VITE_SUPABASE_URL = url
  process.env.VITE_SUPABASE_ANON_KEY = key
}

// Build the offline manifest from this release only, including lazy tabs and fonts.
// The HTML comes from disk so neither OAuth callbacks nor server responses can
// be persisted as the offline entry point.
function offlineShell() {
  return {
    name: 'legacychain-offline-shell',
    apply: (_, { command, mode }) => command === 'build' && mode !== 'demo',
    enforce: 'post',
    writeBundle({ dir }, bundle) {
      const files = [
        'manifest.webmanifest', 'legacychain-icon.svg', 'legacychain-icon-192.png', 'legacychain-icon-512.png', 'legacychain-maskable-512.png',
        ...Object.keys(bundle).filter(name => /^assets\/[^/?#]+\.(js|css|woff2?|png|jpg|svg|webp)$/.test(name)),
      ].sort()
      const assets = files.map(name => {
        const digest = createHash('sha256').update(readFileSync(path.join(dir, name))).digest('base64')
        return ['/' + name, 'sha256-' + digest]
      })
      const html = readFileSync(path.join(dir, 'index.html'), 'utf8')
      const worker = path.join(dir, 'sw.js')
      const source = readFileSync(worker, 'utf8')
      const marker = '/* SHELL */ null'
      if (!source.includes(marker)) throw new Error('Missing offline shell marker in sw.js')
      const version = createHash('sha256').update(source).update(html).update(JSON.stringify(assets)).digest('hex').slice(0, 20)
      writeFileSync(worker, source.replace(marker, () => JSON.stringify({ version, assets, html })))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  envDir: process.env.VERCEL ? '.' : '..',
  plugins: [react(), offlineShell()],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "./src"),
    },
  },
});
