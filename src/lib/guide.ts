// "What should I do next?" — the one suggestion the Library leads with.
// Pure logic so it can be tested; the card that renders it is NextStepCard.

import { lessonTitle } from '@/lib/format'
import { lessonStudy } from '@/lib/study'
import type { Lesson, UUID } from '@/lib/types'

export type NextStep =
  /** Nothing recorded yet: get the first lesson in. */
  | { kind: 'record-first' }
  /** Flashcards are waiting today. */
  | { kind: 'review'; count: number; minutes: number }
  /** Lessons exist but haven't been split into phrases yet. */
  | { kind: 'prepare'; count: number }
  /** Caught up: practise a lesson out loud. */
  | { kind: 'practise'; lessonId: UUID; title: string; phrases: number }
  /** Caught up and nothing to practise: record something new. */
  | { kind: 'record-more' }

export interface GuideInput {
  /** Newest first, as useLessons returns them. */
  lessons: Lesson[]
  /** Cards in today's review session (due + today's new allowance). */
  dueToday: number
}

/** Rough time for a review session: ~25 seconds a card, at least a minute. */
export function reviewMinutes(cards: number): number {
  return Math.max(1, Math.round((cards * 25) / 60))
}

export function nextStep({ lessons, dueToday }: GuideInput): NextStep {
  if (lessons.length === 0) return { kind: 'record-first' }

  if (dueToday > 0) {
    return { kind: 'review', count: dueToday, minutes: reviewMinutes(dueToday) }
  }

  const prepared = lessons.filter((l) => lessonStudy(l))
  const unprepared = lessons.filter((l) => !lessonStudy(l) && l.transcript.trim())

  // Nothing to review and lessons waiting: preparing them unlocks practice.
  if (unprepared.length > 0 && prepared.length === 0) {
    return { kind: 'prepare', count: unprepared.length }
  }

  // Caught up on cards: saying the newest lesson out loud is the best use
  // of the next few minutes.
  const newest = prepared[0]
  if (newest) {
    return {
      kind: 'practise',
      lessonId: newest.id,
      title: lessonTitle(newest),
      phrases: lessonStudy(newest)?.phrases.length ?? 0,
    }
  }

  return { kind: 'record-more' }
}
