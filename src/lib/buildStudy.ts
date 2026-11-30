import { supabase } from '@/lib/supabase'
import { parseStudy } from '@/lib/study'
import type { LessonStudy, UUID } from '@/lib/types'

/**
 * Builds (or rebuilds) the lesson's study material via the `study` Edge
 * Function. Costs one small Claude call, plus a Whisper call for lessons
 * recorded before phrase timings were saved.
 */
export async function buildStudy(
  lessonId: UUID,
  rebuild = false
): Promise<{ study: LessonStudy | null; error: string | null }> {
  const { data, error } = await supabase.functions.invoke<{
    lesson_id: string
    study: unknown
  }>('study', { body: { lesson_id: lessonId, rebuild } })
  if (error) return { study: null, error: await describeFunctionError(error) }
  const study = parseStudy(data?.study)
  return study
    ? { study, error: null }
    : { study: null, error: 'No phrases could be made from this lesson.' }
}

/** Friendlier wording for the errors people will actually see. */
async function describeFunctionError(err: unknown): Promise<string> {
  let detail = err instanceof Error ? err.message : String(err)
  const context = (err as { context?: unknown }).context
  if (context && typeof (context as Response).clone === 'function') {
    try {
      const body = (await (context as Response).clone().json()) as { error?: string }
      if (body.error === 'empty_transcript') return 'This lesson has no transcript yet.'
      if (body.error === 'no_phrases') return 'No phrases could be made from this lesson.'
      if (body.error) detail = body.error
    } catch {
      // not JSON — keep the generic message
    }
  }
  if (/Failed to send|NetworkError|fetch/i.test(detail)) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return `Could not prepare practice: ${detail}`
}
