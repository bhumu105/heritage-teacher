// Flashcard review with a simple Leitner-style spaced-repetition schedule.
//
// Cards come from each lesson's study material (phrases + key words). Progress
// is per learner and lives in this browser's localStorage, keyed by user id.
// Everything here except load/save is pure, so it is easy to test.

import { lessonTitle } from '@/lib/format'
import { lessonStudy } from '@/lib/study'
import type { Lesson, UUID } from '@/lib/types'

export type CardKind = 'phrase' | 'word'
export type Grade = 'again' | 'good' | 'easy'

export interface ReviewCard {
  /** Stable across study rebuilds as long as the text is unchanged. */
  id: string
  lessonId: UUID
  /** Recording session, to look up the lesson's audio. */
  sessionId: UUID
  lessonTitle: string
  kind: CardKind
  /** Source-language text (phrase or word). */
  front: string
  /** English meaning. */
  back: string
  /** For word cards: the phrase it appears in, for context. */
  context: string | null
  /** Where to play in the lesson audio; null = whole recording. */
  start: number | null
  end: number | null
}

export interface CardProgress {
  box: number
  /** Epoch ms when the card is next due. */
  due: number
  reviews: number
  lapses: number
  /** Epoch ms of the first review, for the new-cards-per-day limit. */
  first?: number
  /** Epoch ms of the latest review, so devices can merge (latest wins). */
  last?: number
}

export interface ReviewState {
  version: 1
  cards: Record<string, CardProgress>
  /** Local dates (YYYY-MM-DD) with at least one review, newest last. */
  days: string[]
}

/** Days until the next review for each box. Box 0 = learning. */
export const BOX_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30, 60, 120]
const MAX_BOX = BOX_INTERVAL_DAYS.length - 1
const DAY_MS = 86_400_000
/** How many practice days to remember (enough for any realistic streak). */
const MAX_DAYS = 400

export const SESSION_SIZE = 20
/** New cards introduced per day, so the review pile stays manageable. */
export const NEW_PER_DAY = 10

export function emptyState(): ReviewState {
  return { version: 1, cards: {}, days: [] }
}

/** Small deterministic string hash (FNV-1a), base36. */
export function hashText(text: string): string {
  let h = 0x811c9dc5
  const s = text.normalize('NFC').toLowerCase().trim()
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

export function buildCards(lessons: Lesson[]): ReviewCard[] {
  const cards: ReviewCard[] = []
  for (const lesson of lessons) {
    const study = lessonStudy(lesson)
    if (!study) continue
    const title = lessonTitle(lesson)
    const seen = new Set<string>()
    study.phrases.forEach((p) => {
      if (!p.translation) return
      const id = `${lesson.id}:p:${hashText(p.text)}`
      if (seen.has(id)) return
      seen.add(id)
      cards.push({
        id,
        lessonId: lesson.id,
        sessionId: lesson.session_id,
        lessonTitle: title,
        kind: 'phrase',
        front: p.text,
        back: p.translation,
        context: null,
        start: p.start,
        end: p.end,
      })
    })
    study.words.forEach((w) => {
      const id = `${lesson.id}:w:${hashText(w.term)}`
      if (seen.has(id)) return
      seen.add(id)
      const phrase = study.phrases[w.phrase]
      cards.push({
        id,
        lessonId: lesson.id,
        sessionId: lesson.session_id,
        lessonTitle: title,
        kind: 'word',
        front: w.term,
        back: w.meaning,
        context: phrase?.text ?? null,
        start: phrase?.start ?? null,
        end: phrase?.end ?? null,
      })
    })
  }
  return cards
}

/** Midnight (local time) at the start of the day containing `t`. */
export function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function localDate(t: number): string {
  const d = new Date(t)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export interface DeckSummary {
  /** Seen before and due now. */
  due: number
  /** Never reviewed. */
  fresh: number
  /** Total cards available. */
  total: number
  /** Cards in box >= 3 (reviewed successfully a few times). */
  learned: number
}

export function summarize(cards: ReviewCard[], state: ReviewState, now: number): DeckSummary {
  let due = 0
  let fresh = 0
  let learned = 0
  for (const c of cards) {
    const p = state.cards[c.id]
    if (!p) fresh++
    else {
      if (p.due <= now) due++
      if (p.box >= 3) learned++
    }
  }
  return { due, fresh, total: cards.length, learned }
}

/** How many unseen cards may still be introduced today. */
export function newAllowance(state: ReviewState, now: number, perDay = NEW_PER_DAY): number {
  const today = startOfDay(now)
  let introduced = 0
  for (const p of Object.values(state.cards)) {
    if ((p.first ?? 0) >= today) introduced++
  }
  return Math.max(0, perDay - introduced)
}

/**
 * Picks today's session: overdue cards first (most overdue first), then
 * unseen cards in lesson order up to today's new-card allowance, capped at
 * SESSION_SIZE.
 */
export function pickSession(
  cards: ReviewCard[],
  state: ReviewState,
  now: number,
  size = SESSION_SIZE,
  perDay = NEW_PER_DAY
): ReviewCard[] {
  const due = cards
    .filter((c) => {
      const p = state.cards[c.id]
      return p != null && p.due <= now
    })
    .sort((a, b) => state.cards[a.id].due - state.cards[b.id].due)
  const fresh = cards
    .filter((c) => !state.cards[c.id])
    .slice(0, newAllowance(state, now, perDay))
  return [...due, ...fresh].slice(0, size)
}

/** Next box for a grade, without mutating anything. */
export function nextBox(current: number | null, grade: Grade): number {
  const box = current ?? 0
  if (grade === 'again') return 0
  if (grade === 'good') return Math.min(box + 1, MAX_BOX)
  return Math.min(box + 2, MAX_BOX)
}

/** "today", "tomorrow", "in 3 days", "in 2 weeks", … for a box. */
export function intervalLabel(box: number): string {
  const days = BOX_INTERVAL_DAYS[box] ?? 0
  if (days === 0) return 'again soon'
  if (days === 1) return 'tomorrow'
  if (days < 14) return `in ${days} days`
  if (days < 60) return `in ${Math.round(days / 7)} weeks`
  return `in ${Math.round(days / 30)} months`
}

export function grade(state: ReviewState, cardId: string, g: Grade, now: number): ReviewState {
  const prev = state.cards[cardId]
  const box = nextBox(prev?.box ?? null, g)
  const due = box === 0 ? now : startOfDay(now) + BOX_INTERVAL_DAYS[box] * DAY_MS
  const today = localDate(now)
  return {
    ...state,
    cards: {
      ...state.cards,
      [cardId]: {
        box,
        due,
        reviews: (prev?.reviews ?? 0) + 1,
        lapses: (prev?.lapses ?? 0) + (g === 'again' && prev ? 1 : 0),
        first: prev?.first ?? now,
        last: now,
      },
    },
    days: state.days.includes(today) ? state.days : [...state.days, today].slice(-MAX_DAYS),
  }
}

/**
 * Consecutive days practised, counting back from today. A streak survives
 * until the end of the day after the last practice ("practise today to keep it").
 */
export function streak(days: string[], now: number): number {
  const set = new Set(days)
  let cursor = startOfDay(now)
  if (!set.has(localDate(cursor))) cursor -= DAY_MS
  let count = 0
  while (set.has(localDate(cursor))) {
    count++
    // Step back one calendar day; go via noon so DST shifts can't skip a day.
    const d = new Date(cursor + DAY_MS / 2)
    d.setDate(d.getDate() - 1)
    cursor = startOfDay(d.getTime())
  }
  return count
}

export function practisedToday(days: string[], now: number): boolean {
  return days.includes(localDate(now))
}

export interface DayMark {
  date: string
  /** One-letter weekday, e.g. "M". */
  label: string
  practised: boolean
  today: boolean
}

/** The last `count` days ending today, oldest first, for the week strip. */
export function recentDays(days: string[], now: number, count = 7): DayMark[] {
  const set = new Set(days)
  const marks: DayMark[] = []
  for (let back = count - 1; back >= 0; back--) {
    // Step by calendar day via noon, so DST changes can't skip or repeat one.
    const d = new Date(startOfDay(now) + DAY_MS / 2)
    d.setDate(d.getDate() - back)
    const date = localDate(d.getTime())
    marks.push({
      date,
      label: 'SMTWTFS'[d.getDay()],
      practised: set.has(date),
      today: back === 0,
    })
  }
  return marks
}

// ----- Merging (for syncing between devices) -----

/**
 * Validates review state from storage or the server. Anything malformed is
 * dropped rather than trusted: a bad card entry is skipped, a bad blob is
 * treated as empty.
 */
export function parseReviewState(raw: unknown): ReviewState {
  if (!raw || typeof raw !== 'object') return emptyState()
  const r = raw as Record<string, unknown>
  if (r.version !== 1 || !r.cards || typeof r.cards !== 'object') return emptyState()

  const cards: Record<string, CardProgress> = {}
  for (const [id, value] of Object.entries(r.cards as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue
    const v = value as Record<string, unknown>
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
    const box = num(v.box)
    const due = num(v.due)
    if (box == null || due == null) continue
    cards[id] = {
      box: Math.max(0, Math.min(BOX_INTERVAL_DAYS.length - 1, Math.floor(box))),
      due,
      reviews: num(v.reviews) ?? 0,
      lapses: num(v.lapses) ?? 0,
      ...(num(v.first) != null ? { first: num(v.first) } : {}),
      ...(num(v.last) != null ? { last: num(v.last) } : {}),
    }
  }
  const days = Array.isArray(r.days)
    ? r.days.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
    : []
  return { version: 1, cards, days: [...new Set(days)].sort().slice(-MAX_DAYS) }
}

/** The more recent of two progress records for the same card. */
function newer(a: CardProgress, b: CardProgress): CardProgress {
  const la = a.last ?? 0
  const lb = b.last ?? 0
  if (la !== lb) return la > lb ? a : b
  if (a.reviews !== b.reviews) return a.reviews > b.reviews ? a : b
  return a.due >= b.due ? a : b
}

/**
 * Combines two devices' progress: for each card the most recent review wins,
 * practice days are unioned, and the first-seen time is the earliest known.
 * Commutative and idempotent, so syncing in any order converges.
 */
export function mergeStates(a: ReviewState, b: ReviewState): ReviewState {
  const cards: Record<string, CardProgress> = { ...a.cards }
  for (const [id, pb] of Object.entries(b.cards)) {
    const pa = cards[id]
    if (!pa) {
      cards[id] = pb
      continue
    }
    const winner = newer(pa, pb)
    const firsts = [pa.first, pb.first].filter((x): x is number => x != null)
    cards[id] = firsts.length ? { ...winner, first: Math.min(...firsts) } : winner
  }
  const days = [...new Set([...a.days, ...b.days])].sort().slice(-MAX_DAYS)
  return { version: 1, cards, days }
}

/** True when two states hold the same progress (ignoring key order). */
export function sameState(a: ReviewState, b: ReviewState): boolean {
  const ak = Object.keys(a.cards)
  if (ak.length !== Object.keys(b.cards).length) return false
  if (a.days.length !== b.days.length || a.days.some((d, i) => d !== b.days[i])) return false
  return ak.every((k) => {
    const x = a.cards[k]
    const y = b.cards[k]
    return (
      y != null &&
      x.box === y.box &&
      x.due === y.due &&
      x.reviews === y.reviews &&
      x.lapses === y.lapses &&
      x.first === y.first &&
      x.last === y.last
    )
  })
}

// ----- Persistence (per user, this browser only) -----

const storageKey = (userId: string) => `heritage-teacher:review:${userId}`

export function loadReviewState(userId: string | null | undefined): ReviewState {
  if (!userId) return emptyState()
  try {
    const raw = localStorage.getItem(storageKey(userId))
    return raw ? parseReviewState(JSON.parse(raw)) : emptyState()
  } catch {
    return emptyState()
  }
}

export function saveReviewState(userId: string | null | undefined, state: ReviewState): void {
  if (!userId) return
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state))
  } catch {
    // Storage full or blocked (private mode) — progress just won't persist.
  }
}
