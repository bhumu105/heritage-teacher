import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BOX_INTERVAL_DAYS,
  buildCards,
  emptyState,
  grade,
  hashText,
  intervalLabel,
  loadReviewState,
  localDate,
  newAllowance,
  nextBox,
  pickSession,
  saveReviewState,
  startOfDay,
  streak,
  summarize,
  type ReviewState,
} from '@/lib/review'
import type { Lesson } from '@/lib/types'

const DAY = 86_400_000
// Noon local time, so day arithmetic never trips over midnight.
const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime()

function lesson(id: string, study: unknown, extra: Partial<Lesson> = {}): Lesson {
  return {
    id,
    session_id: `s-${id}`,
    family_id: 'f',
    title: `Lesson ${id}`,
    transcript: 'x',
    translation: null,
    cultural_note: null,
    language_code: 'hr',
    created_at: new Date(NOW).toISOString(),
    deleted_at: null,
    study: study as Lesson['study'],
    ...extra,
  }
}

const STUDY = {
  version: 1,
  phrases: [
    { start: 0, end: 1.5, text: 'Dobro jutro!', translation: 'Good morning!' },
    { start: 1.5, end: 3, text: 'Kako si?', translation: 'How are you?' },
    { start: null, end: null, text: 'Bez prijevoda', translation: '' },
  ],
  words: [{ term: 'jutro', meaning: 'morning', phrase: 0 }],
}

describe('hashText', () => {
  it('is stable and ignores case and surrounding space', () => {
    expect(hashText('Dobro jutro')).toBe(hashText('  dobro JUTRO '))
    expect(hashText('Dobro jutro')).not.toBe(hashText('Dobar dan'))
  })
})

describe('buildCards', () => {
  it('makes phrase and word cards, skipping untranslated phrases and unprepared lessons', () => {
    const cards = buildCards([lesson('a', STUDY), lesson('b', null)])
    expect(cards.map((c) => [c.kind, c.front])).toEqual([
      ['phrase', 'Dobro jutro!'],
      ['phrase', 'Kako si?'],
      ['word', 'jutro'],
    ])
    const word = cards[2]
    expect(word.back).toBe('morning')
    expect(word.context).toBe('Dobro jutro!')
    expect([word.start, word.end]).toEqual([0, 1.5])
    expect(word.sessionId).toBe('s-a')
  })

  it('keeps card ids stable when the study is rebuilt in a different order', () => {
    const before = buildCards([lesson('a', STUDY)]).map((c) => c.id)
    const reordered = { ...STUDY, phrases: [...STUDY.phrases].reverse(), words: [{ ...STUDY.words[0], phrase: 2 }] }
    const after = buildCards([lesson('a', reordered)]).map((c) => c.id)
    expect(new Set(after)).toEqual(new Set(before))
  })
})

describe('grading', () => {
  it('moves a card up a box on "good" and schedules it from the start of today', () => {
    const s = grade(emptyState(), 'c1', 'good', NOW)
    expect(s.cards.c1.box).toBe(1)
    expect(s.cards.c1.due).toBe(startOfDay(NOW) + BOX_INTERVAL_DAYS[1] * DAY)
    expect(s.cards.c1.first).toBe(NOW)
    expect(s.days).toEqual([localDate(NOW)])
  })

  it('"easy" skips a box and "again" resets to learning, counting a lapse', () => {
    let s = grade(emptyState(), 'c1', 'easy', NOW)
    expect(s.cards.c1.box).toBe(2)
    s = grade(s, 'c1', 'again', NOW + 1000)
    expect(s.cards.c1).toMatchObject({ box: 0, due: NOW + 1000, lapses: 1, reviews: 2, first: NOW })
  })

  it('never goes past the last box', () => {
    const last = BOX_INTERVAL_DAYS.length - 1
    expect(nextBox(last, 'easy')).toBe(last)
    expect(nextBox(last - 1, 'easy')).toBe(last)
  })

  it('labels intervals in plain words', () => {
    expect(intervalLabel(0)).toBe('again soon')
    expect(intervalLabel(1)).toBe('tomorrow')
    expect(intervalLabel(2)).toBe('in 3 days')
    expect(intervalLabel(4)).toBe('in 2 weeks')
  })
})

describe('pickSession', () => {
  const cards = buildCards([lesson('a', STUDY)])

  it('puts overdue cards first, most overdue first, then new cards', () => {
    const state: ReviewState = {
      version: 1,
      days: [],
      cards: {
        [cards[1].id]: { box: 1, due: NOW - DAY, reviews: 1, lapses: 0, first: NOW - 3 * DAY },
        [cards[2].id]: { box: 1, due: NOW - 2 * DAY, reviews: 1, lapses: 0, first: NOW - 3 * DAY },
      },
    }
    expect(pickSession(cards, state, NOW).map((c) => c.id)).toEqual([cards[2].id, cards[1].id, cards[0].id])
  })

  it('leaves out cards that are not due yet', () => {
    const state = grade(emptyState(), cards[0].id, 'good', NOW)
    expect(pickSession(cards, state, NOW).map((c) => c.id)).not.toContain(cards[0].id)
  })

  it('limits new cards per day, counting ones already introduced today', () => {
    let state = emptyState()
    state = grade(state, 'other-1', 'good', NOW)
    state = grade(state, 'other-2', 'good', NOW)
    expect(newAllowance(state, NOW, 3)).toBe(1)
    expect(pickSession(cards, state, NOW, 20, 3)).toHaveLength(1)
    // Tomorrow the allowance resets.
    expect(newAllowance(state, NOW + DAY, 3)).toBe(3)
  })

  it('caps the session size', () => {
    expect(pickSession(cards, emptyState(), NOW, 2)).toHaveLength(2)
  })

  it('summarizes due, fresh and learned counts', () => {
    const state: ReviewState = {
      version: 1,
      days: [],
      cards: { [cards[0].id]: { box: 3, due: NOW - 1, reviews: 4, lapses: 0 } },
    }
    expect(summarize(cards, state, NOW)).toEqual({ due: 1, fresh: 2, total: 3, learned: 1 })
  })
})

describe('streak', () => {
  const day = (offset: number) => localDate(NOW + offset * DAY)

  it('counts consecutive days ending today', () => {
    expect(streak([day(-2), day(-1), day(0)], NOW)).toBe(3)
  })

  it('stays alive until the end of the day after the last practice', () => {
    expect(streak([day(-2), day(-1)], NOW)).toBe(2)
  })

  it('breaks on a missed day', () => {
    expect(streak([day(-3), day(-1), day(0)], NOW)).toBe(2)
    expect(streak([day(-3)], NOW)).toBe(0)
  })
})

describe('persistence', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubStorage() {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    return store
  }

  it('round-trips state per user', () => {
    stubStorage()
    const state = grade(emptyState(), 'c1', 'good', NOW)
    saveReviewState('user-1', state)
    expect(loadReviewState('user-1')).toEqual(state)
    expect(loadReviewState('user-2')).toEqual(emptyState())
  })

  it('falls back to empty state on corrupt data or missing storage', () => {
    const store = stubStorage()
    store.set('heritage-teacher:review:u', '{not json')
    expect(loadReviewState('u')).toEqual(emptyState())
    vi.stubGlobal('localStorage', undefined)
    expect(loadReviewState('u')).toEqual(emptyState())
    expect(() => saveReviewState('u', emptyState())).not.toThrow()
  })
})
