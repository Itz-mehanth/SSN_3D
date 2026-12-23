import type { SupabaseClient } from '@supabase/supabase-js'
import type { PlayerAppearance } from './types.ts'

const ONBOARDING_DONE_KEY = 'ssn-world-onboarded-v2'

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1'
  } catch {
    return false
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, '1')
  } catch {
    // Ignore storage errors.
  }
}

export interface EnterResult { ok: boolean; field?: 'name'; error?: string; /** The server's clock, in milliseconds. */ rev?: number }

/** Saves the player's card. The server checks the name and decides who is asking from their sign-in. */
export async function enterCampus(client: SupabaseClient, look: PlayerAppearance, publicKey: string): Promise<EnterResult> {
  try {
    const { data, error } = await client.rpc('enter_campus', {
      p_name: look.name, p_shirt: look.shirtColor, p_car: look.carColor, p_avatar: look.avatar, p_skin: look.skin, p_bio: look.bio, p_key: publicKey,
    })
    // 23503: the account behind this browser's sign-in was deleted, so forget it and start fresh next time.
    if (error?.code === '23503') await client.auth.signOut({ scope: 'local' })
    return error || !data ? { ok: false, error: 'Your card could not be saved. Try again in a moment.' } : data as EnterResult
  } catch {
    return { ok: false, error: 'Your card could not be saved. Check your connection.' }
  }
}
