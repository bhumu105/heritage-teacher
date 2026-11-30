// Edge Function: POST /study  body: { lesson_id: string, rebuild?: boolean }
//
// Turns a lesson into study material for the practice + flashcard features:
//   phrases: short chunks of what the teacher said, each with an English
//            translation and (when Whisper gave timings) start/end seconds so
//            the app can replay just that phrase in the teacher's real voice.
//   words:   key words and expressions, each pointing at the phrase it's in.
//
// Lessons recorded before timings were stored get their segments backfilled
// by re-running Whisper on the stored audio (still gated on record consent).
// Nothing here generates speech — playback is always the original recording.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { json, readJsonBody } from '../_shared/http.ts'
import { adminClient, callerCanSee, hasActiveConsent } from '../_shared/supabase.ts'
import { transcribeAudio, type Segment } from '../_shared/whisper.ts'
import { anthropic, describeError, MODEL, responseText, stopProblem } from '../_shared/claude.ts'

interface Body {
  lesson_id: string
  rebuild?: boolean
}

interface Phrase {
  start: number | null
  end: number | null
  text: string
  translation: string
}

interface Word {
  term: string
  meaning: string
  phrase: number
}

const STUDY_SCHEMA = {
  type: 'object',
  properties: {
    phrases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          segment: { type: 'integer' },
          text: { type: 'string' },
          translation: { type: 'string' },
        },
        required: ['segment', 'text', 'translation'],
        additionalProperties: false,
      },
    },
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          meaning: { type: 'string' },
          phrase: { type: 'integer' },
        },
        required: ['term', 'meaning', 'phrase'],
        additionalProperties: false,
      },
    },
  },
  required: ['phrases', 'words'],
  additionalProperties: false,
}

serve(async (req) => {
  const parsed = await readJsonBody<Body>(req)
  if ('response' in parsed) return parsed.response
  const body = parsed.body
  if (!body.lesson_id) return json({ error: 'missing_lesson_id' }, 400)

  if (!(await callerCanSee(req, 'lessons', body.lesson_id))) {
    return json({ error: 'lesson_not_found' }, 404)
  }

  const admin = adminClient()
  const { data: lesson, error } = await admin
    .from('lessons')
    .select('id, session_id, transcript, language_code, segments, study')
    .eq('id', body.lesson_id)
    .single()
  if (error || !lesson) return json({ error: 'lesson_not_found' }, 404)
  if (lesson.study && !body.rebuild) {
    return json({ lesson_id: lesson.id, study: lesson.study })
  }
  if (!lesson.transcript?.trim()) return json({ error: 'empty_transcript' }, 400)

  // 1. Make sure we have timed segments, backfilling from the audio if needed.
  let segments: Segment[] = Array.isArray(lesson.segments) ? lesson.segments : []
  if (segments.length === 0) {
    segments = await backfillSegments(admin, lesson.id, lesson.session_id, lesson.language_code)
  }

  // 2. Ask Claude to translate phrase by phrase and pick out key words.
  const numbered = segments.length
    ? segments.map((s, i) => `[${i}] ${s.text}`).join('\n')
    : '(no timed segments — split the transcript yourself)'

  const prompt = `A grandparent recorded themselves teaching their family their native language (language code "${lesson.language_code}"). Turn the recording into study material for a heritage learner whose first language is English.

Authoritative transcript (the family may have corrected Whisper's spelling, so prefer this wording):
"""
${lesson.transcript}
"""

Timed segments from the recording, numbered:
${numbered}

Return:
- phrases: ${
    segments.length
      ? 'exactly one entry per numbered segment, in order, with `segment` set to its number. `text` is that segment in the source language, spelled as in the authoritative transcript. If a segment is only noise, silence or filler with no real speech, give it an empty `text`.'
      : 'split the transcript into short, sayable phrases (one sentence or less each), in order, each with `segment` set to -1.'
  } \`translation\` is natural, conversational English for that phrase alone.
- words: 3 to 10 of the most useful words or short expressions for a learner, especially ones the grandparent is explicitly teaching. \`term\` is the form used in the recording, \`meaning\` is a short English gloss (add the dictionary form in brackets if it differs, e.g. "walnuts (orah)"), and \`phrase\` is the 0-based index into your phrases array where it appears. Use [] if there is nothing worth learning.

Keep the grandparent's warmth. Never invent content that isn't in the recording.`

  let message
  try {
    message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: STUDY_SCHEMA },
      },
      messages: [{ role: 'user', content: prompt }],
    })
  } catch (e) {
    return json({ error: 'claude_failed', detail: describeError(e) }, 502)
  }
  const problem = stopProblem(message)
  if (problem) return json({ error: 'claude_failed', detail: problem }, 502)

  let raw: { phrases: { segment: number; text: string; translation: string }[]; words: Word[] }
  try {
    raw = JSON.parse(responseText(message))
  } catch {
    return json({ error: 'claude_failed', detail: 'Reply was not valid JSON.' }, 502)
  }

  // 3. Attach timings and drop empty phrases, remapping word → phrase indexes.
  const phrases: Phrase[] = []
  const indexMap = new Map<number, number>()
  raw.phrases.forEach((p, i) => {
    const text = p.text?.trim()
    if (!text) return
    const seg = segments[p.segment]
    indexMap.set(i, phrases.length)
    phrases.push({
      start: seg ? seg.start : null,
      end: seg ? seg.end : null,
      text,
      translation: p.translation?.trim() ?? '',
    })
  })
  const words: Word[] = raw.words
    .filter((w) => w.term?.trim() && w.meaning?.trim() && indexMap.has(w.phrase))
    .map((w) => ({ term: w.term.trim(), meaning: w.meaning.trim(), phrase: indexMap.get(w.phrase)! }))

  if (phrases.length === 0) return json({ error: 'no_phrases' }, 422)

  const study = { version: 1, phrases, words, built_at: new Date().toISOString() }
  const { error: uErr } = await admin.from('lessons').update({ study }).eq('id', lesson.id)
  if (uErr) return json({ error: 'update_failed', detail: uErr.message }, 500)

  return json({ lesson_id: lesson.id, study })
})

/**
 * Re-runs Whisper on the lesson's stored audio to get phrase timings, and
 * saves them on the lesson. Returns [] (untimed study) when there's no audio,
 * no active record consent, or Whisper fails — practice still works, it just
 * replays the whole recording instead of one phrase.
 */
async function backfillSegments(
  admin: ReturnType<typeof adminClient>,
  lessonId: string,
  sessionId: string,
  languageCode: string
): Promise<Segment[]> {
  const { data: session } = await admin
    .from('recording_sessions')
    .select('raw_audio_uri, teacher_id')
    .eq('id', sessionId)
    .maybeSingle()
  if (!session?.raw_audio_uri) return []
  if (!(await hasActiveConsent(admin, session.teacher_id, 'record'))) return []

  const path = session.raw_audio_uri.replace(/^recordings\//, '')
  const { data: audio } = await admin.storage.from('recordings').download(path)
  if (!audio) return []

  const filename = path.split('/').pop() || 'audio.webm'
  const language = languageCode && languageCode !== 'unknown' ? languageCode : null
  const result = await transcribeAudio(audio, filename, language)
  if (!result.ok || result.segments.length === 0) return []

  await admin.from('lessons').update({ segments: result.segments }).eq('id', lessonId)
  return result.segments
}
