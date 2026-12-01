// Pure helpers for lesson study material (no network), so they're testable.
import type { Lesson, LessonStudy, StudyPhrase, StudyWord } from '@/lib/types'

/**
 * Validates the `study` JSON stored on a lesson. The column is free-form
 * jsonb, so never trust its shape: anything malformed reads as "no study".
 */
export function parseStudy(raw: unknown): LessonStudy | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.phrases)) return null

  const phrases: StudyPhrase[] = []
  for (const p of r.phrases) {
    if (!p || typeof p !== 'object') continue
    const q = p as Record<string, unknown>
    if (typeof q.text !== 'string' || !q.text.trim()) continue
    const start = typeof q.start === 'number' && Number.isFinite(q.start) ? q.start : null
    const end = typeof q.end === 'number' && Number.isFinite(q.end) ? q.end : null
    phrases.push({
      text: q.text.trim(),
      translation: typeof q.translation === 'string' ? q.translation.trim() : '',
      start: start != null && end != null && end > start ? start : null,
      end: start != null && end != null && end > start ? end : null,
      ...storedKey(q.key),
    })
  }
  if (phrases.length === 0) return null

  const words: StudyWord[] = []
  if (Array.isArray(r.words)) {
    for (const w of r.words) {
      if (!w || typeof w !== 'object') continue
      const q = w as Record<string, unknown>
      if (typeof q.term !== 'string' || typeof q.meaning !== 'string') continue
      if (!q.term.trim() || !q.meaning.trim()) continue
      const phrase =
        typeof q.phrase === 'number' && q.phrase >= 0 && q.phrase < phrases.length
          ? Math.floor(q.phrase)
          : 0
      words.push({ term: q.term.trim(), meaning: q.meaning.trim(), phrase, ...storedKey(q.key) })
    }
  }

  return {
    version: 1,
    phrases,
    words,
    built_at: typeof r.built_at === 'string' ? r.built_at : undefined,
    ...(typeof r.edited_at === 'string' && Number.isFinite(Date.parse(r.edited_at))
      ? { edited_at: r.edited_at }
      : {}),
  }
}

function storedKey(raw: unknown): { key?: string } {
  return typeof raw === 'string' && raw.trim() ? { key: raw.trim() } : {}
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

/**
 * What identifies a phrase's flashcard. Normally its wording; once the family
 * corrects that wording, the stored key keeps the card the same card.
 */
export function phraseKey(phrase: Pick<StudyPhrase, 'text' | 'key'>): string {
  return phrase.key ?? hashText(phrase.text)
}

export function wordKey(word: Pick<StudyWord, 'term' | 'key'>): string {
  return word.key ?? hashText(word.term)
}

export function lessonStudy(lesson: Lesson): LessonStudy | null {
  return parseStudy(lesson.study)
}

/** True when at least one phrase knows where it sits in the audio. */
export function isTimed(study: LessonStudy): boolean {
  return study.phrases.some((p) => p.start != null)
}
