import { buildStudy } from '@/lib/buildStudy'
import { describeTranscribeError } from '@/lib/pipelineErrors'
import { supabase } from '@/lib/supabase'
import type { Lesson, RecordingSession, UUID } from '@/lib/types'

/**
 * Upload a captured blob to the private `recordings` bucket, honouring the
 * {family_id}/{session_id}/{filename} path convention that the storage RLS
 * policies enforce. Returns the storage path (NOT a public URL).
 */
export async function uploadToRecordings(
  familyId: UUID,
  sessionId: UUID,
  filenameNoExt: string,
  extension: string,
  blob: Blob
): Promise<{ path: string; error: string | null }> {
  const path = `${familyId}/${sessionId}/${filenameNoExt}.${extension}`
  const { error } = await supabase.storage.from('recordings').upload(path, blob, {
    contentType: blob.type,
    upsert: true,
  })
  return { path, error: error?.message ?? null }
}

/**
 * Create an open session row. URIs are set to null now and populated after
 * the consent clip + main audio uploads finish.
 */
export async function createRecordingSession(
  familyId: UUID,
  teacherId: UUID,
  recordedBy: UUID
): Promise<{ session: RecordingSession | null; error: string | null }> {
  const { data, error } = await supabase
    .from('recording_sessions')
    .insert({
      family_id: familyId,
      teacher_id: teacherId,
      recorded_by: recordedBy,
      status: 'pending',
    })
    .select('*')
    .single()
  return { session: data, error: error?.message ?? null }
}

export async function attachConsentClip(
  sessionId: UUID,
  path: string
): Promise<string | null> {
  const { error } = await supabase
    .from('recording_sessions')
    .update({ consent_clip_uri: path })
    .eq('id', sessionId)
  return error?.message ?? null
}

export async function attachLessonAudio(
  sessionId: UUID,
  path: string,
  /** Null when the length isn't known (some added files don't say). */
  durationSeconds: number | null
): Promise<string | null> {
  const { error } = await supabase
    .from('recording_sessions')
    .update({ raw_audio_uri: path, duration_seconds: durationSeconds })
    .eq('id', sessionId)
  return error?.message ?? null
}

/**
 * supabase-js surfaces non-2xx responses as FunctionsHttpError and throws
 * away the JSON body by default. Our Edge Functions put a structured
 * `{ error, detail }` payload in the body, so we try hard to dig it back
 * out for display.
 */
async function extractFunctionErrorBody(err: unknown): Promise<string> {
  if (!err) return 'unknown'
  if (typeof err !== 'object') return String(err)
  const maybeContext = (err as { context?: unknown }).context
  if (maybeContext && typeof (maybeContext as Response).text === 'function') {
    try {
      const text = await (maybeContext as Response).clone().text()
      if (text) return text
    } catch {
      // fall through to message
    }
  }
  const message = (err as { message?: string }).message
  return message ?? JSON.stringify(err)
}

/**
 * Triggers the transcribe Edge Function — which in turn writes the lessons
 * row and flips session.status to 'ready'. Returns the transcript on success.
 */
export async function invokeTranscribe(sessionId: UUID): Promise<{
  lessonId: UUID | null
  transcript: string | null
  error: string | null
}> {
  const { data, error } = await supabase.functions.invoke<{
    lesson_id: string
    transcript: string
    language_code: string
  }>('transcribe', { body: { session_id: sessionId } })
  if (error) {
    const body = await extractFunctionErrorBody(error)
    return { lessonId: null, transcript: null, error: body }
  }
  return {
    lessonId: data?.lesson_id ?? null,
    transcript: data?.transcript ?? null,
    error: null,
  }
}

/**
 * Triggers the translate Edge Function. Safe to call multiple times — the
 * function short-circuits if `lesson.translation` is already populated.
 */
export async function invokeTranslate(lessonId: UUID): Promise<{
  translation: string | null
  error: string | null
}> {
  const { data, error } = await supabase.functions.invoke<{
    lesson_id: string
    translation: string
  }>('translate', { body: { lesson_id: lessonId } })
  if (error) {
    const body = await extractFunctionErrorBody(error)
    return { translation: null, error: body }
  }
  return { translation: data?.translation ?? null, error: null }
}

/**
 * Fetch a lesson by id. Used after transcription to read back the final row
 * (and again after translation if we want to display without a separate
 * round-trip).
 */
export async function fetchLesson(lessonId: UUID): Promise<Lesson | null> {
  const { data, error } = await supabase
    .from('lessons')
    .select('*')
    .eq('id', lessonId)
    .single()
  if (error) {
    console.error('[recording] fetchLesson failed', error.code)
    return null
  }
  return data
}

/** The stages a recording goes through to become a lesson, in order. */
export type PipelineStep = 'uploading' | 'transcribing' | 'translating' | 'preparing'

export const PIPELINE_STEPS: { key: PipelineStep; label: string }[] = [
  { key: 'uploading', label: 'Saving the recording' },
  { key: 'transcribing', label: 'Writing down what was said' },
  { key: 'translating', label: 'Translating to English' },
  { key: 'preparing', label: 'Making practice phrases' },
]

export interface LessonAudioInput {
  familyId: UUID
  /** A session that already has its spoken-consent clip attached. */
  sessionId: UUID
  blob: Blob
  extension: string
  durationSeconds: number | null
}

export interface LessonAudioResult {
  lessonId: UUID | null
  transcript: string | null
  translation: string | null
  /** Set when no lesson could be made. */
  error: string | null
  /** The lesson was saved, but translating it failed. */
  translationError: string | null
  /** Practice phrases weren't made; the lesson page can make them later. */
  studySkipped: boolean
}

/**
 * Turns one piece of audio into a lesson: save it, write down what was said,
 * translate it, and make practice phrases. Used for a lesson recorded just
 * now and for a recording the family already had. `onProgress` fires as each
 * stage starts, with whatever text exists so far.
 */
export async function processLessonAudio(
  input: LessonAudioInput,
  onProgress: (
    step: PipelineStep,
    soFar: { lessonId?: UUID; transcript?: string; translation?: string }
  ) => void = () => {}
): Promise<LessonAudioResult> {
  const result: LessonAudioResult = {
    lessonId: null,
    transcript: null,
    translation: null,
    error: null,
    translationError: null,
    studySkipped: false,
  }

  // 1. Save the audio.
  onProgress('uploading', {})
  const { path, error: upErr } = await uploadToRecordings(
    input.familyId,
    input.sessionId,
    'audio',
    input.extension,
    input.blob
  )
  if (upErr) return { ...result, error: `Saving the recording failed: ${upErr}` }
  const attachErr = await attachLessonAudio(input.sessionId, path, input.durationSeconds)
  if (attachErr) return { ...result, error: `Saving the recording failed: ${attachErr}` }

  // 2. Write down what was said (server-side Whisper). This creates the lesson.
  onProgress('transcribing', {})
  const { lessonId, transcript, error: txErr } = await invokeTranscribe(input.sessionId)
  if (txErr || !lessonId) return { ...result, error: describeTranscribeError(txErr) }
  result.lessonId = lessonId
  result.transcript = transcript ?? ''

  // 3. Translate (server-side Claude). The transcript still counts as a
  //    successful capture if this fails.
  onProgress('translating', { lessonId, transcript: result.transcript })
  const { translation, error: trErr } = await invokeTranslate(lessonId)
  if (trErr) result.translationError = trErr
  else result.translation = translation ?? ''

  // 4. Study material for practice + flashcards. Optional: if it fails, the
  //    lesson page offers a "Prepare practice" button instead.
  onProgress('preparing', {
    lessonId,
    transcript: result.transcript,
    ...(result.translation != null ? { translation: result.translation } : {}),
  })
  const { error: studyErr } = await buildStudy(lessonId)
  if (studyErr) result.studySkipped = true

  return result
}
