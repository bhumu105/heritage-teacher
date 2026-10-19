import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createDemoClient, IS_DEMO } from './demo'
import type { Database } from './types'

function createRealClient(): SupabaseClient<Database> {
  const url = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

  if (!url || !anonKey) {
    // Surface the misconfiguration loudly instead of silently failing at request time.
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.local'
    )
  }

  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
}

// In demo mode (see demo.ts) the app talks to an in-memory fake instead.
export const supabase: SupabaseClient<Database> = IS_DEMO
  ? (createDemoClient() as unknown as SupabaseClient<Database>)
  : createRealClient()
