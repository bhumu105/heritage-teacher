import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Lesson } from '@/lib/types'

interface Snapshot {
  familyId: string
  lessons: Lesson[]
  error: string | null
}

const NO_LESSONS: Lesson[] = []

/**
 * The family's lessons, newest first, kept live via a realtime subscription.
 */
export function useLessons(familyId: string | null) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)

  useEffect(() => {
    if (!familyId) return
    let active = true

    supabase
      .from('lessons')
      .select('*')
      .eq('family_id', familyId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return
        setSnapshot({ familyId, lessons: data ?? [], error: error?.message ?? null })
      })

    const channel = supabase
      .channel(`lessons:${familyId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lessons', filter: `family_id=eq.${familyId}` },
        (payload) => {
          setSnapshot((prev) => {
            if (!prev || prev.familyId !== familyId) return prev
            const lessons = prev.lessons
            const row = payload.new as Lesson
            let next = lessons
            if (payload.eventType === 'INSERT') next = [row, ...lessons]
            else if (payload.eventType === 'UPDATE')
              next = row.deleted_at
                ? lessons.filter((l) => l.id !== row.id)
                : lessons.map((l) => (l.id === row.id ? row : l))
            else if (payload.eventType === 'DELETE')
              next = lessons.filter((l) => l.id !== (payload.old as Lesson).id)
            return { ...prev, lessons: next }
          })
        }
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [familyId])

  const current = familyId && snapshot?.familyId === familyId ? snapshot : null
  return {
    lessons: current?.lessons ?? NO_LESSONS,
    loading: familyId != null && !current,
    error: current?.error ?? null,
  }
}
