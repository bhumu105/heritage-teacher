import { useMemo, useState } from 'react'
import { LibraryGrid } from '@/components/LibraryGrid'
import { NextStepCard } from '@/components/NextStepCard'
import { useAuth } from '@/hooks/useAuth'
import { useLessons } from '@/hooks/useLessons'
import { useReviewState } from '@/hooks/useReviewState'
import { useTeacher } from '@/hooks/useTeacher'
import { nextStep } from '@/lib/guide'
import { languageLabel } from '@/lib/languages'
import { buildCards, pickSession, practisedToday, streak } from '@/lib/review'

export function LibraryPage() {
  const { user, familyId } = useAuth()
  const { lessons, loading, error } = useLessons(familyId)
  const { teacher } = useTeacher(familyId)
  const { state } = useReviewState(user?.id)
  const [now] = useState(() => Date.now())

  const teacherName = teacher?.display_name ?? null
  const count = lessons.length

  const step = useMemo(() => {
    const dueToday = pickSession(buildCards(lessons), state, now).length
    return nextStep({ lessons, dueToday })
  }, [lessons, state, now])

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm text-muted-foreground">Lessons from</p>
        <h1 className="text-3xl font-semibold sm:text-4xl">{teacherName ?? 'your family'}</h1>
        {teacher && (
          <p className="mt-1 text-muted-foreground">
            {languageLabel(teacher.native_language)}
            {!loading && ` · ${count} ${count === 1 ? 'lesson' : 'lessons'}`}
          </p>
        )}
      </section>

      {/* Wait for lessons before suggesting anything, so the card doesn't
          flash "record your first lesson" at a family that has dozens. */}
      {!loading && !error && (
        <NextStepCard
          step={step}
          teacherName={teacherName}
          streak={streak(state.days, now)}
          practisedToday={practisedToday(state.days, now)}
        />
      )}

      <LibraryGrid lessons={lessons} loading={loading} error={error} />
    </div>
  )
}
