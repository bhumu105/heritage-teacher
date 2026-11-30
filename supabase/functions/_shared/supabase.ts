// Supabase clients for Edge Functions.
//
// The functions write with the service role (bypassing RLS), so every
// function must first prove the *caller* is allowed to touch the row. That
// check runs through a second client carrying the caller's own JWT, so the
// normal family-membership RLS policies decide.

import { createClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

export function adminClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false },
  })
}

function callerClient(req: Request) {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
}

/**
 * True when the signed-in caller can read this row under RLS, i.e. they are
 * a member of the family it belongs to. Deleted lessons are invisible too.
 */
export async function callerCanSee(
  req: Request,
  table: 'lessons' | 'recording_sessions',
  id: string
): Promise<boolean> {
  if (!req.headers.get('Authorization')) return false
  const { data, error } = await callerClient(req)
    .from(table)
    .select('id')
    .eq('id', id)
    .maybeSingle()
  return !error && data != null
}

/** Is there an active (unrevoked) consent of this scope for the teacher? */
export async function hasActiveConsent(
  admin: ReturnType<typeof adminClient>,
  teacherId: string,
  scope: 'record' | 'archive' | 'train' | 'voice'
): Promise<boolean> {
  const { data } = await admin
    .from('consent_records')
    .select('id')
    .eq('teacher_id', teacherId)
    .eq('scope', scope)
    .is('revoked_at', null)
    .limit(1)
  return (data?.length ?? 0) > 0
}
