import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const DEFAULT_SUPABASE_URL = 'https://mitwemsqhjlkpjjmkdwu.supabase.co'

let cachedClient: SupabaseClient | null | undefined

export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL
  const anonKey = (
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ??
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  )?.trim()

  if (!url || !anonKey) return null
  return { url, anonKey }
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient
  const config = getSupabaseConfig()
  if (!config) {
    cachedClient = null
    return null
  }
  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 12,
      },
    },
  })
  return cachedClient
}

export async function ensureAnonymousSession(client: SupabaseClient): Promise<string | null> {
  try {
    const { data: sessionData } = await client.auth.getSession()
    if (sessionData.session?.user?.id) {
      return sessionData.session.user.id
    }
    const { data, error } = await client.auth.signInAnonymously()
    if (error || !data.user?.id) return null
    return data.user.id
  } catch {
    return null
  }
}
