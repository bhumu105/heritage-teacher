// Edge Function: POST /extract-note  body: { lesson_id: string }
// If the transcript contains a brief story or cultural aside around a
// vocabulary item, extract a single-sentence "cultural note" for the lesson
// card. Returns null if there's nothing worth noting.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { json, readJsonBody } from '../_shared/http.ts'
import { adminClient, callerCanSee } from '../_shared/supabase.ts'
import { anthropic, describeError, MODEL, responseText, stopProblem } from '../_shared/claude.ts'

interface Body {
  lesson_id: string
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
    .select('id, transcript, translation, cultural_note, language_code')
    .eq('id', body.lesson_id)
    .single()
  if (error || !lesson) return json({ error: 'lesson_not_found' }, 404)
  if (lesson.cultural_note) return json({ lesson_id: lesson.id, cultural_note: lesson.cultural_note })

  const prompt = `You are reading a transcript of a grandparent teaching their family their native language (language code: ${lesson.language_code}).

If the transcript contains a brief personal story, memory, or cultural aside the grandparent mentions while teaching a word or phrase, summarise it in ONE sentence, in English, as if captioning it for a family keepsake. Keep the grandparent's voice and warmth.

If there is no story or aside — just vocabulary drill — respond with exactly "NONE".

Transcript (source language):
"""
${lesson.transcript}
"""

English translation (for context):
"""
${lesson.translation ?? '(not yet translated)'}
"""`

  let message
  try {
    message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: prompt }],
    })
  } catch (e) {
    return json({ error: 'claude_failed', detail: describeError(e) }, 502)
  }
  const problem = stopProblem(message)
  if (problem) return json({ error: 'claude_failed', detail: problem }, 502)

  const raw = responseText(message)
  const cultural_note = raw === 'NONE' || raw === '' ? null : raw

  const { error: uErr } = await admin
    .from('lessons')
    .update({ cultural_note })
    .eq('id', lesson.id)
  if (uErr) return json({ error: 'update_failed', detail: uErr.message }, 500)

  return json({ lesson_id: lesson.id, cultural_note })
})
