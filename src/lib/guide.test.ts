import { describe, expect, it } from 'vitest'
import { nextStep, reviewMinutes } from '@/lib/guide'
import type { Lesson } from '@/lib/types'

const STUDY = {
  version: 1 as const,
  phrases: [
    { start: null, end: null, text: 'Dobro jutro!', translation: 'Good morning!' },
    { start: null, end: null, text: 'Kako si?', translation: 'How are you?' },
  ],
  words: [],
}

function lesson(id: string, extra: Partial<Lesson> = {}): Lesson {
  return {
    id,
    session_id: `s-${id}`,
    family_id: 'f',
    title: `Lesson ${id}`,
    transcript: 'Dobro jutro! Kako si?',
    translation: null,
    cultural_note: null,
    language_code: 'hr',
    created_at: '2026-11-30T10:00:00Z',
    deleted_at: null,
    study: null,
    ...extra,
  }
}

describe('nextStep', () => {
  it('asks a brand-new family to record their first lesson', () => {
    expect(nextStep({ lessons: [], dueToday: 0 })).toEqual({ kind: 'record-first' })
  })

  it('puts waiting flashcards first', () => {
    const step = nextStep({ lessons: [lesson('a', { study: STUDY })], dueToday: 9 })
    expect(step).toEqual({ kind: 'review', count: 9, minutes: 4 })
  })

  it('suggests preparing lessons when none are ready for practice', () => {
    const step = nextStep({ lessons: [lesson('a'), lesson('b')], dueToday: 0 })
    expect(step).toEqual({ kind: 'prepare', count: 2 })
  })

  it('suggests practising the newest prepared lesson once caught up', () => {
    const lessons = [lesson('new'), lesson('ready', { study: STUDY }), lesson('older', { study: STUDY })]
    expect(nextStep({ lessons, dueToday: 0 })).toEqual({
      kind: 'practise',
      lessonId: 'ready',
      title: 'Lesson ready',
      phrases: 2,
    })
  })

  it('falls back to recording when lessons have no transcript to work with', () => {
    expect(nextStep({ lessons: [lesson('a', { transcript: '  ' })], dueToday: 0 })).toEqual({
      kind: 'record-more',
    })
  })
})

describe('reviewMinutes', () => {
  it('never promises less than a minute', () => {
    expect(reviewMinutes(1)).toBe(1)
    expect(reviewMinutes(20)).toBe(8)
  })
})
