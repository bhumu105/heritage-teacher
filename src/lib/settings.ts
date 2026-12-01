import { eraseAllRecordings } from '@/lib/consents'
import { supabase } from '@/lib/supabase'
import type { UUID } from '@/lib/types'

export interface FamilySummary {
  name: string
  created_by: UUID
}

export async function fetchFamily(
  familyId: UUID
): Promise<FamilySummary | null> {
  const { data, error } = await supabase
    .from('families')
    .select('name, created_by')
    .eq('id', familyId)
    .maybeSingle()
  if (error || !data) return null
  return { name: data.name, created_by: data.created_by }
}

/** @deprecated use fetchFamily — left for any direct call sites. */
export async function fetchFamilyName(familyId: UUID): Promise<string | null> {
  const f = await fetchFamily(familyId)
  return f?.name ?? null
}

export async function renameFamily(
  familyId: UUID,
  name: string
): Promise<string | null> {
  const { error } = await supabase
    .from('families')
    .update({ name })
    .eq('id', familyId)
  return error?.message ?? null
}

/**
 * Delete the whole family for good. Recordings go first, through the
 * erase-recordings function, so no audio is left behind in Storage; then the
 * family row, whose ON DELETE CASCADE removes members, teachers, consents and
 * the consent history. If the recordings can't be erased the family is left
 * untouched, so nothing is ever orphaned. Owner only (RLS and the function).
 */
export async function deleteFamily(familyId: UUID): Promise<string | null> {
  const { data: teachers, error: tErr } = await supabase
    .from('teachers')
    .select('id')
    .eq('family_id', familyId)
  if (tErr) return tErr.message
  for (const t of teachers ?? []) {
    const { error } = await eraseAllRecordings(t.id)
    if (error) return error
  }
  const { error } = await supabase.from('families').delete().eq('id', familyId)
  return error?.message ?? null
}
