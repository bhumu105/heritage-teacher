// Edge Function: POST /translate  body: { lesson_id: string }
// Reads a lesson's transcript, asks Claude Haiku for an English translation,
// writes it back to the lesson row.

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
    .select('id, transcript, language_code, translation')
    .eq('id', body.lesson_id)
    .single()
  if (error || !lesson) return json({ error: 'lesson_not_found' }, 404)
  if (lesson.translation) return json({ lesson_id: lesson.id, translation: lesson.translation })
  if (!lesson.transcript?.trim()) return json({ error: 'empty_transcript' }, 400)

  const prompt = `You are translating a short audio transcript of a grandparent teaching their family their native language. The source language code is "${lesson.language_code}".

Translate this to natural, conversational English. Preserve the teaching intent — if they are pointing out a word and then using it in a sentence, keep that structure. Output ONLY the translation, no preamble.

Transcript:
"""
${lesson.transcript}
"""`

  let message
  try {
    message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 4096,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: prompt }],
    })
  } catch (e) {
    return json({ error: 'claude_failed', detail: describeError(e) }, 502)
  }
  const problem = stopProblem(message)
  if (problem) return json({ error: 'claude_failed', detail: problem }, 502)

  const translation = responseText(message)
  const { error: uErr } = await admin
    .from('lessons')
    .update({ translation })
    .eq('id', lesson.id)
  if (uErr) return json({ error: 'update_failed', detail: uErr.message }, 500)

  return json({ lesson_id: lesson.id, translation })
})
