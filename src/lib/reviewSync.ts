import { supabase } from '@/lib/supabase'
import { mergeStates, parseReviewState, type ReviewState } from '@/lib/review'
import type { UUID } from '@/lib/types'

/**
 * Reads this learner's progress from the server. `available: false` means the
 * server couldn't be reached (offline, or the table doesn't exist yet), not
 * that there's no progress.
 */
async function fetchRemote(
  userId: UUID
): Promise<{ available: boolean; state: ReviewState | null }> {
  const { data, error } = await supabase
    .from('review_state')
    .select('state')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return { available: false, state: null }
  return { available: true, state: data ? parseReviewState(data.state) : null }
}

/**
 * Merges local progress with the server copy and saves the result back, so
 * reviews made on other devices are never overwritten. Returns the merged
 * state, or null if the server couldn't be reached.
 */
export async function syncReviewState(
  userId: UUID,
  local: ReviewState
): Promise<ReviewState | null> {
  try {
    const remote = await fetchRemote(userId)
    if (!remote.available) return null
    const merged = remote.state ? mergeStates(remote.state, local) : local
    const { error } = await supabase
      .from('review_state')
      .upsert({ user_id: userId, state: merged, updated_at: new Date().toISOString() })
    return error ? null : merged
  } catch {
    return null
  }
}
