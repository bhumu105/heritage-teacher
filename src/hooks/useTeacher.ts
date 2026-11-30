import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { ConsentScope, Teacher } from '@/lib/types'

interface UseTeacherResult {
  loading: boolean
  teacher: Teacher | null
  activeScopes: Set<ConsentScope>
  error: string | null
  /** Convenience: does the teacher have an active consent for `scope`? */
  has: (scope: ConsentScope) => boolean
  refresh: () => Promise<void>
}

interface Snapshot {
  familyId: string | null
  teacher: Teacher | null
  activeScopes: Set<ConsentScope>
  error: string | null
}

const NO_SCOPES = new Set<ConsentScope>()

async function fetchSnapshot(familyId: string | null): Promise<Snapshot> {
  const empty = { familyId, teacher: null, activeScopes: NO_SCOPES, error: null }
  if (!familyId) return empty

  const { data: teachers, error: tErr } = await supabase
    .from('teachers')
    .select('*')
    .eq('family_id', familyId)
    .limit(1)
  if (tErr) return { ...empty, error: tErr.message }
  const teacher = teachers?.[0] ?? null
  if (!teacher) return empty

  const { data: consents, error: cErr } = await supabase
    .from('consent_records')
    .select('scope')
    .eq('teacher_id', teacher.id)
    .is('revoked_at', null)
  if (cErr) return { ...empty, teacher, error: cErr.message }
  return {
    familyId,
    teacher,
    activeScopes: new Set((consents ?? []).map((c) => c.scope as ConsentScope)),
    error: null,
  }
}

/**
 * Loads the first teacher for a family + the set of currently-active consent
 * scopes (revoked_at IS NULL). Used by the record page to short-circuit if
 * the grandparent hasn't granted `record` consent yet.
 */
export function useTeacher(familyId: string | null): UseTeacherResult {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    let active = true
    fetchSnapshot(familyId).then((s) => {
      if (active) setSnapshot(s)
    })
    return () => {
      active = false
    }
  }, [familyId])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    const s = await fetchSnapshot(familyId)
    setSnapshot(s)
    setRefreshing(false)
  }, [familyId])

  // A snapshot for a different family (or none yet) means we're loading.
  const current = snapshot?.familyId === familyId ? snapshot : null
  const activeScopes = current?.activeScopes ?? NO_SCOPES

  return {
    loading: !current || refreshing,
    teacher: current?.teacher ?? null,
    activeScopes,
    error: current?.error ?? null,
    has: (scope) => activeScopes.has(scope),
    refresh,
  }
}
