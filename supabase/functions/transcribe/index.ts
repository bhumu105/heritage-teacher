// Edge Function: POST /transcribe  body: { session_id: string }
// Downloads the raw recording from Storage, calls Whisper, writes a lessons row
// (with timed segments for phrase practice), and flips the session status to
// 'ready'. Re-enforces consent server-side.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { json, readJsonBody } from '../_shared/http.ts'
import { adminClient, callerCanSee, hasActiveConsent } from '../_shared/supabase.ts'
import { transcribeAudio } from '../_shared/whisper.ts'

interface Body {
  session_id: string
}

serve(async (req) => {
  const parsed = await readJsonBody<Body>(req)
  if ('response' in parsed) return parsed.response
  const body = parsed.body
  if (!body.session_id) return json({ error: 'missing_session_id' }, 400)

  // Only members of the session's family may trigger (paid) transcription.
  if (!(await callerCanSee(req, 'recording_sessions', body.session_id))) {
    return json({ error: 'session_not_found' }, 404)
  }

  const admin = adminClient()

  // 1. Load the session.
  const { data: session, error: sErr } = await admin
    .from('recording_sessions')
    .select('*')
    .eq('id', body.session_id)
    .single()
  if (sErr || !session) return json({ error: 'session_not_found' }, 404)
  if (!session.raw_audio_uri) return json({ error: 'no_audio' }, 400)
  if (!session.consent_clip_uri) return json({ error: 'missing_consent_clip' }, 403)

  // 1b. Load the teacher so we can tell Whisper which language to expect.
  // Auto-detection is unreliable on short clips and on lower-resource languages
  // like Slovene — Whisper has mis-tagged real Slovene as Latin in the wild.
  const { data: teacher } = await admin
    .from('teachers')
    .select('native_language')
    .eq('id', session.teacher_id)
    .maybeSingle()
  const declaredLanguage = teacher?.native_language?.toLowerCase() ?? null

  // 2. Verify there's an active 'record' consent for this teacher.
  if (!(await hasActiveConsent(admin, session.teacher_id, 'record'))) {
    return json({ error: 'no_record_consent' }, 403)
  }

  await admin
    .from('recording_sessions')
    .update({ status: 'transcribing' })
    .eq('id', session.id)

  const fail = async (payload: Record<string, unknown>, status: number) => {
    await admin.from('recording_sessions').update({ status: 'failed' }).eq('id', session.id)
    return json(payload, status)
  }

  // 3. Download the audio blob from storage.
  const path = session.raw_audio_uri.replace(/^recordings\//, '')
  const { data: audioBlob, error: dErr } = await admin.storage
    .from('recordings')
    .download(path)
  if (dErr || !audioBlob) {
    return fail({ error: 'download_failed', detail: dErr?.message }, 500)
  }

  // 4. Call Whisper with the real filename (webm, m4a from iOS, ogg, …).
  const filename = path.split('/').pop() || 'audio.webm'
  const whisper = await transcribeAudio(audioBlob, filename, declaredLanguage)
  if (!whisper.ok) return fail({ error: 'whisper_failed', detail: whisper.detail }, 502)

  // 5. Write the lesson, mark session ready.
  // Prefer the teacher-declared language over Whisper's detection — the
  // declaration is the source of truth, and translate/extract-note/study all
  // read language_code back out.
  const { data: lesson, error: lErr } = await admin
    .from('lessons')
    .insert({
      session_id: session.id,
      family_id: session.family_id,
      transcript: whisper.text,
      segments: whisper.segments,
      language_code: declaredLanguage ?? whisper.language ?? 'unknown',
    })
    .select()
    .single()
  if (lErr || !lesson) return fail({ error: 'insert_failed', detail: lErr?.message }, 500)

  await admin.from('recording_sessions').update({ status: 'ready' }).eq('id', session.id)

  return json({
    lesson_id: lesson.id,
    transcript: lesson.transcript,
    language_code: lesson.language_code,
  })
})
