// Edge Function: POST /erase-recordings
//   body: { lesson_id: string }   erase one lesson and its recording
//      or { teacher_id: string }  erase every recording of this teacher and
//                                 withdraw all of their consents (owner only)
//
// "Erase" means gone: the audio files (lesson audio and the spoken consent
// clip) are removed from Storage and the session, lesson, transcript,
// translation and study rows are deleted. Nothing is kept "for the record"
// except a line in the consent history saying that an erasure happened, by
// whom and when. This is what the consent form promises the teacher.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { json, readJsonBody } from '../_shared/http.ts'
import { adminClient, callerCanSee, callerClient, callerId } from '../_shared/supabase.ts'

interface Body {
  lesson_id?: string
  teacher_id?: string
}

type Admin = ReturnType<typeof adminClient>

interface SessionRow {
  id: string
  family_id: string
  teacher_id: string
}

serve(async (req) => {
  const parsed = await readJsonBody<Body>(req)
  if ('response' in parsed) return parsed.response
  const body = parsed.body
  if (!body.lesson_id === !body.teacher_id) {
    return json({ error: 'need_lesson_id_or_teacher_id' }, 400)
  }

  const actor = await callerId(req)
  if (!actor) return json({ error: 'not_signed_in' }, 401)
  const admin = adminClient()

  // ----- One lesson: any family member who can see it. -----
  if (body.lesson_id) {
    if (!(await callerCanSee(req, 'lessons', body.lesson_id))) {
      return json({ error: 'lesson_not_found' }, 404)
    }
    const { data: lesson } = await admin
      .from('lessons')
      .select('id, session_id')
      .eq('id', body.lesson_id)
      .maybeSingle()
    if (!lesson) return json({ error: 'lesson_not_found' }, 404)
    const { data: session } = await admin
      .from('recording_sessions')
      .select('id, family_id, teacher_id')
      .eq('id', lesson.session_id)
      .maybeSingle()
    if (!session) return json({ error: 'session_not_found' }, 404)

    const result = await eraseSessions(admin, [session as SessionRow])
    if ('error' in result) return json(result, 500)
    await logErasure(admin, session as SessionRow, actor, { what: 'lesson', ...result })
    return json({ erased: 'lesson', ...result })
  }

  // ----- Everything for a teacher: the family owner only. -----
  const teacherId = body.teacher_id!
  if (!(await callerCanSee(req, 'teachers', teacherId))) {
    return json({ error: 'teacher_not_found' }, 404)
  }
  const { data: teacher } = await admin
    .from('teachers')
    .select('id, family_id')
    .eq('id', teacherId)
    .maybeSingle()
  if (!teacher) return json({ error: 'teacher_not_found' }, 404)
  const { data: family } = await admin
    .from('families')
    .select('created_by')
    .eq('id', teacher.family_id)
    .maybeSingle()
  if (family?.created_by !== actor) return json({ error: 'owner_only' }, 403)

  // Withdraw consent first, as the caller, so the history shows who did it
  // and no new recording can start while files are being removed.
  const { error: revokeErr } = await callerClient(req)
    .from('consent_records')
    .update({ revoked_at: new Date().toISOString() })
    .eq('teacher_id', teacherId)
    .is('revoked_at', null)
  if (revokeErr) return json({ error: 'withdraw_failed', detail: revokeErr.message }, 500)

  const { data: sessions, error: sErr } = await admin
    .from('recording_sessions')
    .select('id, family_id, teacher_id')
    .eq('teacher_id', teacherId)
  if (sErr) return json({ error: 'list_failed', detail: sErr.message }, 500)

  const result = await eraseSessions(admin, (sessions ?? []) as SessionRow[])
  if ('error' in result) return json(result, 500)
  await logErasure(
    admin,
    { id: '', family_id: teacher.family_id, teacher_id: teacherId },
    actor,
    { what: 'all', ...result }
  )
  return json({ erased: 'all', ...result })
})

/**
 * Removes every stored file of each session, then the session rows (which
 * cascade to their lessons). Files go first: if a file can't be removed the
 * rows stay, so the app never loses track of audio that still exists.
 */
async function eraseSessions(
  admin: Admin,
  sessions: SessionRow[]
): Promise<{ sessions: number; files: number } | { error: string; detail: string }> {
  let files = 0
  for (const s of sessions) {
    const folder = `${s.family_id}/${s.id}`
    const { data: listed, error: listErr } = await admin.storage
      .from('recordings')
      .list(folder, { limit: 1000 })
    if (listErr) return { error: 'storage_list_failed', detail: listErr.message }
    const paths = (listed ?? []).map((f) => `${folder}/${f.name}`)
    if (paths.length > 0) {
      const { error: rmErr } = await admin.storage.from('recordings').remove(paths)
      if (rmErr) return { error: 'storage_remove_failed', detail: rmErr.message }
      files += paths.length
    }
    const { error: delErr } = await admin.from('recording_sessions').delete().eq('id', s.id)
    if (delErr) return { error: 'delete_failed', detail: delErr.message }
  }
  return { sessions: sessions.length, files }
}

async function logErasure(
  admin: Admin,
  session: SessionRow,
  actor: string,
  details: Record<string, unknown>
) {
  await admin.from('consent_events').insert({
    family_id: session.family_id,
    teacher_id: session.teacher_id,
    kind: 'erased',
    actor,
    details,
  })
}
