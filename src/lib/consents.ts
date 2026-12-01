import { supabase } from '@/lib/supabase'
import type { ConsentEvent, ConsentRecord, UUID } from '@/lib/types'

/**
 * Active (not revoked) consent rows for a teacher, newest first. Returns the
 * full row so callers can show `granted_via` and `granted_at` in the UI.
 */
export async function listActiveConsents(
  teacherId: UUID
): Promise<ConsentRecord[]> {
  const { data, error } = await supabase
    .from('consent_records')
    .select('*')
    .eq('teacher_id', teacherId)
    .is('revoked_at', null)
    .order('granted_at', { ascending: false })
  if (error || !data) return []
  return data as ConsentRecord[]
}

/**
 * Attest that a paper consent form is on file for this teacher. This is the
 * gating consent for the record flow — without an active `record` row the
 * RecordPage refuses to start a session. It is an honour-system attestation:
 * a claim that a signed form exists, not stored proof.
 */
export async function grantRecordConsentFromPaperForm(
  teacherId: UUID
): Promise<string | null> {
  const { error } = await supabase.from('consent_records').insert({
    teacher_id: teacherId,
    scope: 'record',
    granted_via: 'paper-signed',
  })
  return error?.message ?? null
}

/**
 * Withdraw the teacher's consent: every active consent row is stamped as
 * revoked, so no new recording can start (the Record page and the server
 * both check). Existing lessons stay until they are erased. Any family
 * member can do this, because it only ever makes the app do less.
 */
export async function withdrawConsent(teacherId: UUID): Promise<string | null> {
  const { error } = await supabase
    .from('consent_records')
    .update({ revoked_at: new Date().toISOString() })
    .eq('teacher_id', teacherId)
    .is('revoked_at', null)
  return error?.message ?? null
}

/** The teacher's consent history, newest first. Read-only by design. */
export async function listConsentEvents(teacherId: UUID): Promise<ConsentEvent[]> {
  const { data, error } = await supabase
    .from('consent_events')
    .select('*')
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as ConsentEvent[]
}

interface EraseResult {
  sessions: number
  files: number
}

async function erase(body: {
  lesson_id?: UUID
  teacher_id?: UUID
}): Promise<{ result: EraseResult | null; error: string | null }> {
  const { data, error } = await supabase.functions.invoke<EraseResult>('erase-recordings', {
    body,
  })
  if (!error) return { result: data ?? { sessions: 0, files: 0 }, error: null }

  let code = error instanceof Error ? error.message : String(error)
  const context = (error as { context?: unknown }).context
  if (context && typeof (context as Response).clone === 'function') {
    try {
      const payload = (await (context as Response).clone().json()) as { error?: string }
      if (payload.error) code = payload.error
    } catch {
      // not JSON — keep the generic message
    }
  }
  const message =
    code === 'owner_only'
      ? 'Only the family owner can delete all recordings.'
      : code === 'lesson_not_found'
        ? 'That lesson no longer exists.'
        : /Failed to send|NetworkError|fetch/i.test(code)
          ? 'Could not reach the server. Nothing was deleted. Check your connection and try again.'
          : `Could not delete: ${code}`
  return { result: null, error: message }
}

/**
 * Permanently delete one lesson: its audio, the spoken consent clip for that
 * session, the transcript, translation and practice material.
 */
export async function eraseLesson(lessonId: UUID): Promise<string | null> {
  return (await erase({ lesson_id: lessonId })).error
}

/**
 * Permanently delete every recording of this teacher and withdraw their
 * consent. Family owner only (enforced on the server).
 */
export async function eraseAllRecordings(
  teacherId: UUID
): Promise<{ result: EraseResult | null; error: string | null }> {
  return erase({ teacher_id: teacherId })
}
