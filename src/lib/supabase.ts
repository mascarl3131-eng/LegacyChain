import { createClient } from '@supabase/supabase-js'

const demo = import.meta.env.MODE === 'demo'
const supabaseUrl = demo ? 'https://preview.invalid' : import.meta.env.VITE_SUPABASE_URL
const supabaseKey = demo ? 'offline-preview' : import.meta.env.VITE_SUPABASE_ANON_KEY

export const sessionKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
export const supabase = createClient(supabaseUrl, supabaseKey, { auth: { storageKey: sessionKey } })
