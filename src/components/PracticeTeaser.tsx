import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Flame, GraduationCap } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useReviewState } from '@/hooks/useReviewState'
import { buildCards, pickSession, practisedToday, streak } from '@/lib/review'
import type { Lesson } from '@/lib/types'

/**
 * Library nudge towards today's flashcards. Hidden until at least one lesson
 * has been prepared for practice.
 */
export function PracticeTeaser({ lessons }: { lessons: Lesson[] }) {
  const { user } = useAuth()
  const [now] = useState(() => Date.now())
  const cards = useMemo(() => buildCards(lessons), [lessons])
  const { state } = useReviewState(user?.id)

  if (cards.length === 0) return null

  const due = pickSession(cards, state, now).length
  const days = streak(state.days, now)
  const done = practisedToday(state.days, now)

  return (
    <Link
      to="/practice"
      className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-5 transition hover:border-accent/60 hover:shadow-md active:scale-[0.99]"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <GraduationCap className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-heading text-xl font-semibold">
          {due > 0 ? `${due} ${due === 1 ? 'card' : 'cards'} to review` : 'All caught up'}
        </span>
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {days > 0 ? (
            <>
              <Flame className="h-4 w-4 text-orange-500" />
              {days}-day streak{done ? '' : ' · practise today to keep it'}
            </>
          ) : (
            'Practise a few minutes a day to start a streak'
          )}
        </span>
      </span>
      <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
    </Link>
  )
}
