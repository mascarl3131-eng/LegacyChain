import path from "path"
import { Buffer } from "node:buffer"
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

// https://vite.dev/config/
export default defineConfig({
  base: './',
  envDir: process.env.VERCEL ? '.' : '..',
  plugins: [react()],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(path.dirname(fileURLToPath(import.meta.url)), "./src"),
    },
  },
});
