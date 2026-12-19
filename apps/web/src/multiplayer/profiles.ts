import type { SupabaseClient } from '@supabase/supabase-js'
import {
  createDefaultAppearance,
  saveAppearance,
  sanitizeAvatar,
  sanitizeBio,
  sanitizeColor,
  sanitizeName,
  sanitizeSkin,
  type PlayerAppearance,
} from './types'

export interface ProfileLoadResult {
  appearance: PlayerAppearance
  isNew: boolean
  persistedRemote: boolean
}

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

export async function loadPlayerProfile(
  client: SupabaseClient | null,
  userId: string,
): Promise<ProfileLoadResult> {
  const local = createDefaultAppearance(userId)
  if (!client || !userId || userId.startsWith('peer-')) {
    return { appearance: local, isNew: !hasCompletedOnboarding(), persistedRemote: false }
  }

  try {
    const { data, error } = await client
      .from('player_profiles')
      .select('display_name, accent_color, avatar, skin, car_color, bio')
      .eq('id', userId)
      .maybeSingle()

    if (error || !data) {
      return { appearance: local, isNew: !hasCompletedOnboarding(), persistedRemote: false }
    }

    const appearance = saveAppearance({
      name: sanitizeName(data.display_name, local.name),
      avatar: sanitizeAvatar(data.avatar, local.avatar),
      skin: sanitizeSkin(data.skin, local.skin),
      shirtColor: sanitizeColor(data.accent_color, local.shirtColor),
      carColor: sanitizeColor(data.car_color, local.carColor),
      bio: sanitizeBio(data.bio),
    })
    markOnboardingCompleted()
    return { appearance, isNew: false, persistedRemote: true }
  } catch {
    return { appearance: local, isNew: !hasCompletedOnboarding(), persistedRemote: false }
  }
}

export async function savePlayerProfile(
  client: SupabaseClient | null,
  userId: string,
  draft: PlayerAppearance,
): Promise<{ appearance: PlayerAppearance; persistedRemote: boolean; error?: string }> {
  const clean = saveAppearance(draft)
  markOnboardingCompleted()
  if (!client || !userId || userId.startsWith('peer-')) {
    return { appearance: clean, persistedRemote: false }
  }

  try {
    const { error } = await client.from('player_profiles').upsert(
      {
        id: userId,
        display_name: clean.name,
        accent_color: clean.shirtColor,
        avatar: clean.avatar,
        skin: clean.skin,
        car_color: clean.carColor,
        bio: clean.bio,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    )
    if (error) {
      return { appearance: clean, persistedRemote: false, error: error.message }
    }
    return { appearance: clean, persistedRemote: true }
  } catch {
    return { appearance: clean, persistedRemote: false }
  }
}
