// Correcting the AI's wording, phrase by phrase. Pure, so it's testable.
//
// The speech-to-text and the translation both make mistakes, especially in
// smaller languages. A family member fixes them here without the lesson's
// phrases being thrown away and rebuilt: timings stay, and each flashcard
// stays the same card so nobody loses their review progress.

import { hashText, phraseKey, wordKey } from '@/lib/study'
import type { LessonStudy, StudyPhrase, StudyWord } from '@/lib/types'

export interface PhraseDraft {
  text: string
  translation: string
  removed: boolean
}

export interface WordDraft {
  term: string
  meaning: string
  removed: boolean
}

/** The editable copy of a lesson's study. Indexes line up with the study's. */
export interface StudyDraft {
  phrases: PhraseDraft[]
  words: WordDraft[]
}

export function draftFromStudy(study: LessonStudy): StudyDraft {
  return {
    phrases: study.phrases.map((p) => ({ text: p.text, translation: p.translation, removed: false })),
    words: study.words.map((w) => ({ term: w.term, meaning: w.meaning, removed: false })),
  }
}

/** True when a key word goes because the phrase it belongs to is being removed. */
export function wordGoesWithPhrase(study: LessonStudy, draft: StudyDraft, index: number): boolean {
  const word = study.words[index]
  return word != null && draft.phrases[word.phrase]?.removed === true
}

export function isDraftDirty(study: LessonStudy, draft: StudyDraft): boolean {
  return (
    study.phrases.some((p, i) => {
      const d = draft.phrases[i]
      return !d || d.removed || d.text.trim() !== p.text || d.translation.trim() !== p.translation
    }) ||
    study.words.some((w, i) => {
      const d = draft.words[i]
      return !d || d.removed || d.term.trim() !== w.term || d.meaning.trim() !== w.meaning
    })
  )
}

/** Why the draft can't be saved yet, in words for the person editing. */
export function draftProblem(study: LessonStudy, draft: StudyDraft): string | null {
  if (draft.phrases.every((p) => p.removed)) {
    return 'Keep at least one phrase. To remove everything, delete the lesson instead.'
  }
  const emptyPhrase = draft.phrases.findIndex((p) => !p.removed && !p.text.trim())
  if (emptyPhrase >= 0) {
    return `Phrase ${emptyPhrase + 1} is empty. Write what was said, or remove the phrase.`
  }
  const halfWord = draft.words.findIndex(
    (w, i) =>
      !w.removed &&
      !wordGoesWithPhrase(study, draft, i) &&
      (!w.term.trim() || !w.meaning.trim())
  )
  if (halfWord >= 0) {
    return `Key word ${halfWord + 1} needs both the word and its meaning. Fill them in, or remove it.`
  }
  return null
}

export interface AppliedDraft {
  study: LessonStudy
  /** The lesson's full transcript, rebuilt. Undefined when no wording changed. */
  transcript?: string
  /** The lesson's full translation, rebuilt. Undefined when no English changed. */
  translation?: string | null
}

/**
 * Applies a draft to the study it was made from. Call `draftProblem` first.
 * `editedAt` is an ISO timestamp, passed in so this stays pure.
 */
export function applyDraft(study: LessonStudy, draft: StudyDraft, editedAt: string): AppliedDraft {
  // Phrases: drop the removed ones, remembering where the rest end up.
  const keptPhrases: { old: StudyPhrase; text: string; translation: string }[] = []
  const newIndex = new Map<number, number>()
  let removedAny = false
  let wordingChanged = false
  let englishChanged = false
  study.phrases.forEach((old, i) => {
    const d = draft.phrases[i]
    if (d?.removed) {
      removedAny = true
      return
    }
    const text = d ? d.text.trim() : old.text
    const translation = d ? d.translation.trim() : old.translation
    if (text !== old.text) wordingChanged = true
    if (translation !== old.translation) englishChanged = true
    newIndex.set(i, keptPhrases.length)
    keptPhrases.push({ old, text, translation })
  })

  const phraseKeys = assignKeys(
    keptPhrases.map((p) => ({ before: phraseKey(p.old), now: hashText(p.text) }))
  )
  const phrases: StudyPhrase[] = keptPhrases.map((p, i) => ({
    start: p.old.start,
    end: p.old.end,
    text: p.text,
    translation: p.translation,
    ...phraseKeys[i],
  }))

  // Key words: drop the removed ones and those whose phrase is gone.
  const keptWords: { old: StudyWord; term: string; meaning: string; phrase: number }[] = []
  study.words.forEach((old, i) => {
    const d = draft.words[i]
    const phrase = newIndex.get(old.phrase)
    if (d?.removed || phrase == null) return
    keptWords.push({
      old,
      term: d ? d.term.trim() : old.term,
      meaning: d ? d.meaning.trim() : old.meaning,
      phrase,
    })
  })
  const wordKeys = assignKeys(
    keptWords.map((w) => ({ before: wordKey(w.old), now: hashText(w.term) }))
  )
  const words: StudyWord[] = keptWords.map((w, i) => ({
    term: w.term,
    meaning: w.meaning,
    phrase: w.phrase,
    ...wordKeys[i],
  }))

  const next: LessonStudy = {
    version: 1,
    phrases,
    words,
    built_at: study.built_at,
    edited_at: editedAt,
  }

  // The phrases are the lesson's text, so the full transcript and translation
  // follow them. Left alone when nothing in them changed.
  const out: AppliedDraft = { study: next }
  if (wordingChanged || removedAny) {
    out.transcript = phrases.map((p) => p.text).join(' ')
  }
  if (englishChanged || removedAny) {
    out.translation =
      phrases
        .map((p) => p.translation)
        .filter(Boolean)
        .join(' ') || null
  }
  return out
}

/**
 * Decides which flashcard each item is after an edit. `before` is the card it
 * was, `now` is the card its new wording would make from scratch.
 *
 *  - Items that end up with the same wording share one card.
 *  - If one of them never changed, that is the card: the others merge into it.
 *  - Otherwise the first of them keeps the card it had, unless another item
 *    has a better claim to it (it still has that wording, or took it first).
 *    Then it becomes a new card.
 *
 * Returns `{ key }` only where the card differs from what the wording alone
 * would give, so untouched items store nothing extra.
 */
function assignKeys(items: { before: string; now: string }[]): { key?: string }[] {
  const wordings = new Set(items.map((it) => it.now))
  const unchanged = new Set(items.filter((it) => it.before === it.now).map((it) => it.now))
  const cardFor = new Map<string, string>() // wording -> card
  const taken = new Set<string>()

  for (const it of items) {
    if (cardFor.has(it.now)) continue
    let card = it.now
    if (!unchanged.has(it.now) && !wordings.has(it.before) && !taken.has(it.before)) {
      card = it.before
    }
    cardFor.set(it.now, card)
    taken.add(card)
  }

  return items.map((it) => {
    const card = cardFor.get(it.now)!
    return card === it.now ? {} : { key: card }
  })
}
