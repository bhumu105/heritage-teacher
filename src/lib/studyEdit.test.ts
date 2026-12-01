import { describe, expect, it } from 'vitest'
import { buildCards } from '@/lib/review'
import { hashText, parseStudy } from '@/lib/study'
import {
  applyDraft,
  draftFromStudy,
  draftProblem,
  isDraftDirty,
  wordGoesWithPhrase,
  type StudyDraft,
} from '@/lib/studyEdit'
import type { Lesson, LessonStudy } from '@/lib/types'

const WHEN = '2026-12-01T10:00:00.000Z'

const STUDY: LessonStudy = {
  version: 1,
  built_at: '2026-11-30T09:00:00.000Z',
  phrases: [
    { start: 0, end: 1.5, text: 'Dobro yutro!', translation: 'Good morning!' },
    { start: 1.5, end: 3, text: 'Kako si?', translation: 'How is you?' },
    { start: 3, end: 4, text: 'Thanks for watching.', translation: 'Thanks for watching.' },
  ],
  words: [
    { term: 'yutro', meaning: 'morning', phrase: 0 },
    { term: 'kako', meaning: 'how', phrase: 1 },
    { term: 'watching', meaning: 'watching', phrase: 2 },
  ],
}

function lesson(study: LessonStudy): Lesson {
  return {
    id: 'a',
    session_id: 's-a',
    family_id: 'f',
    title: 'Greetings',
    transcript: 'Dobro yutro! Kako si? Thanks for watching.',
    translation: 'Good morning! How is you? Thanks for watching.',
    cultural_note: null,
    language_code: 'hr',
    created_at: WHEN,
    deleted_at: null,
    study,
  }
}

/** A draft with some fields changed, by phrase / word index. */
function edit(
  study: LessonStudy,
  change: (draft: StudyDraft) => void
): StudyDraft {
  const draft = draftFromStudy(study)
  change(draft)
  return draft
}

describe('draftFromStudy / isDraftDirty', () => {
  it('starts as a clean copy of the study', () => {
    const draft = draftFromStudy(STUDY)
    expect(draft.phrases.map((p) => p.text)).toEqual(STUDY.phrases.map((p) => p.text))
    expect(draft.words.map((w) => w.term)).toEqual(['yutro', 'kako', 'watching'])
    expect(isDraftDirty(STUDY, draft)).toBe(false)
  })

  it('ignores space added around the text', () => {
    const draft = edit(STUDY, (d) => (d.phrases[0].text = '  Dobro yutro!  '))
    expect(isDraftDirty(STUDY, draft)).toBe(false)
  })

  it('notices a changed word, translation or removal', () => {
    expect(isDraftDirty(STUDY, edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro!')))).toBe(true)
    expect(isDraftDirty(STUDY, edit(STUDY, (d) => (d.phrases[1].translation = 'How are you?')))).toBe(true)
    expect(isDraftDirty(STUDY, edit(STUDY, (d) => (d.phrases[2].removed = true)))).toBe(true)
    expect(isDraftDirty(STUDY, edit(STUDY, (d) => (d.words[0].meaning = 'the morning')))).toBe(true)
    expect(isDraftDirty(STUDY, edit(STUDY, (d) => (d.words[1].removed = true)))).toBe(true)
  })
})

describe('draftProblem', () => {
  it('is null for a clean draft', () => {
    expect(draftProblem(STUDY, draftFromStudy(STUDY))).toBeNull()
  })

  it('refuses an empty phrase, naming it', () => {
    const draft = edit(STUDY, (d) => (d.phrases[1].text = '   '))
    expect(draftProblem(STUDY, draft)).toMatch(/Phrase 2/)
  })

  it('refuses removing every phrase', () => {
    const draft = edit(STUDY, (d) => d.phrases.forEach((p) => (p.removed = true)))
    expect(draftProblem(STUDY, draft)).toMatch(/at least one phrase/)
  })

  it('refuses a half-filled key word, but not one that is being removed', () => {
    const half = edit(STUDY, (d) => (d.words[1].meaning = ''))
    expect(draftProblem(STUDY, half)).toMatch(/Key word 2/)

    const removed = edit(STUDY, (d) => {
      d.words[1].meaning = ''
      d.words[1].removed = true
    })
    expect(draftProblem(STUDY, removed)).toBeNull()

    // Word 3 belongs to phrase 3; removing the phrase removes the word.
    const gone = edit(STUDY, (d) => {
      d.words[2].term = ''
      d.phrases[2].removed = true
    })
    expect(draftProblem(STUDY, gone)).toBeNull()
  })
})

describe('wordGoesWithPhrase', () => {
  it('is true only for words of a removed phrase', () => {
    const draft = edit(STUDY, (d) => (d.phrases[2].removed = true))
    expect(wordGoesWithPhrase(STUDY, draft, 2)).toBe(true)
    expect(wordGoesWithPhrase(STUDY, draft, 0)).toBe(false)
  })
})

describe('applyDraft', () => {
  it('changes nothing but the edited stamp when the draft is clean', () => {
    const out = applyDraft(STUDY, draftFromStudy(STUDY), WHEN)
    expect(out.study.phrases).toEqual(STUDY.phrases)
    expect(out.study.words).toEqual(STUDY.words)
    expect(out.transcript).toBeUndefined()
    expect(out.translation).toBeUndefined()
  })

  it('applies corrections, keeps timings and stamps the edit', () => {
    const draft = edit(STUDY, (d) => {
      d.phrases[0].text = ' Dobro jutro! '
      d.phrases[1].translation = 'How are you?'
      d.words[0].term = 'jutro'
    })
    const out = applyDraft(STUDY, draft, WHEN)

    expect(out.study.phrases[0]).toMatchObject({ start: 0, end: 1.5, text: 'Dobro jutro!' })
    expect(out.study.phrases[1]).toMatchObject({ start: 1.5, end: 3, translation: 'How are you?' })
    expect(out.study.words[0]).toMatchObject({ term: 'jutro', meaning: 'morning', phrase: 0 })
    expect(out.study.edited_at).toBe(WHEN)
    expect(out.study.built_at).toBe(STUDY.built_at)
  })

  it('rebuilds the full transcript and translation from the phrases', () => {
    const draft = edit(STUDY, (d) => {
      d.phrases[0].text = 'Dobro jutro!'
      d.phrases[1].translation = 'How are you?'
    })
    const out = applyDraft(STUDY, draft, WHEN)
    expect(out.transcript).toBe('Dobro jutro! Kako si? Thanks for watching.')
    expect(out.translation).toBe('Good morning! How are you? Thanks for watching.')
  })

  it('leaves the transcript alone when only English changed, and the other way round', () => {
    const english = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[1].translation = 'How are you?')), WHEN)
    expect(english.transcript).toBeUndefined()
    expect(english.translation).toBe('Good morning! How are you? Thanks for watching.')

    const words = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro!')), WHEN)
    expect(words.transcript).toBe('Dobro jutro! Kako si? Thanks for watching.')
    expect(words.translation).toBeUndefined()
  })

  it('removes a phrase, its key words, and re-points the words that stay', () => {
    const draft = edit(STUDY, (d) => (d.phrases[0].removed = true))
    const out = applyDraft(STUDY, draft, WHEN)

    expect(out.study.phrases.map((p) => p.text)).toEqual(['Kako si?', 'Thanks for watching.'])
    expect(out.study.words).toEqual([
      { term: 'kako', meaning: 'how', phrase: 0 },
      { term: 'watching', meaning: 'watching', phrase: 1 },
    ])
    expect(out.transcript).toBe('Kako si? Thanks for watching.')
    expect(out.translation).toBe('How is you? Thanks for watching.')
  })

  it('removes a key word on its own', () => {
    const out = applyDraft(STUDY, edit(STUDY, (d) => (d.words[2].removed = true)), WHEN)
    expect(out.study.words.map((w) => w.term)).toEqual(['yutro', 'kako'])
    expect(out.study.phrases).toHaveLength(3)
    expect(out.transcript).toBeUndefined()
  })

  it('survives being stored and read back', () => {
    const draft = edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro!'))
    const out = applyDraft(STUDY, draft, WHEN)
    expect(parseStudy(JSON.parse(JSON.stringify(out.study)))).toEqual(out.study)
  })
})

describe('flashcards after a correction', () => {
  const ids = (study: LessonStudy) => buildCards([lesson(study)]).map((c) => c.id)

  it('keeps every card id, so nobody loses their progress', () => {
    const draft = edit(STUDY, (d) => {
      d.phrases[0].text = 'Dobro jutro!'
      d.phrases[1].translation = 'How are you?'
      d.words[0].term = 'jutro'
    })
    const out = applyDraft(STUDY, draft, WHEN)

    expect(ids(out.study)).toEqual(ids(STUDY))
    const cards = buildCards([lesson(out.study)])
    expect(cards[0].front).toBe('Dobro jutro!')
    expect(cards[1].back).toBe('How are you?')
    expect(cards.find((c) => c.kind === 'word')?.front).toBe('jutro')
  })

  it('keeps the id through a second correction', () => {
    const once = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro')), WHEN)
    const twice = applyDraft(
      once.study,
      edit(once.study, (d) => (d.phrases[0].text = 'Dobro jutro!')),
      WHEN
    )
    expect(ids(twice.study)).toEqual(ids(STUDY))
  })

  it('stores no key for wording that was not changed', () => {
    const out = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro!')), WHEN)
    expect(out.study.phrases[0].key).toBe(hashText('Dobro yutro!'))
    expect(out.study.phrases[1].key).toBeUndefined()
    expect(out.study.words[1].key).toBeUndefined()
  })

  it('drops the key again when the wording is changed back', () => {
    const once = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[0].text = 'Dobro jutro!')), WHEN)
    const back = applyDraft(
      once.study,
      edit(once.study, (d) => (d.phrases[0].text = 'Dobro yutro!')),
      WHEN
    )
    expect(back.study.phrases[0].key).toBeUndefined()
    expect(ids(back.study)).toEqual(ids(STUDY))
  })

  it('removes only the cards of what was removed', () => {
    const out = applyDraft(STUDY, edit(STUDY, (d) => (d.phrases[2].removed = true)), WHEN)
    const before = ids(STUDY)
    const after = ids(out.study)
    expect(after).toHaveLength(before.length - 2) // the phrase and its key word
    expect(after.every((id) => before.includes(id))).toBe(true)
  })

  // A grandparent often says a phrase twice; the AI may mishear one of them.
  const REPEATED: LessonStudy = {
    version: 1,
    phrases: [
      { start: 0, end: 1, text: 'Dobro jutro', translation: 'Good morning' },
      { start: 1, end: 2, text: 'Dobro yutro', translation: 'Good morning' },
    ],
    words: [],
  }

  it('merges a corrected repeat into the card that was already right', () => {
    const out = applyDraft(REPEATED, edit(REPEATED, (d) => (d.phrases[1].text = 'Dobro jutro')), WHEN)
    const cards = buildCards([lesson(out.study)])
    expect(cards).toHaveLength(1)
    expect(cards[0].id).toBe(ids(REPEATED)[0])
  })

  it('gives a repeat its own card when only one of two identical phrases changes', () => {
    const twins: LessonStudy = {
      version: 1,
      phrases: [
        { start: 0, end: 1, text: 'Hvala', translation: 'Thanks' },
        { start: 1, end: 2, text: 'Hvala', translation: 'Thanks' },
      ],
      words: [],
    }
    const out = applyDraft(twins, edit(twins, (d) => (d.phrases[0].text = 'Hvala lijepa')), WHEN)
    const cards = buildCards([lesson(out.study)])
    expect(cards.map((c) => c.front)).toEqual(['Hvala lijepa', 'Hvala'])
    // The untouched phrase keeps the original card; the changed one is new.
    expect(cards[1].id).toBe(ids(twins)[0])
    expect(new Set(cards.map((c) => c.id)).size).toBe(2)
  })

  it('never lets two different phrases share one card', () => {
    const twins: LessonStudy = {
      version: 1,
      phrases: [
        { start: 0, end: 1, text: 'Hvala', translation: 'Thanks' },
        { start: 1, end: 2, text: 'Hvala', translation: 'Thanks' },
      ],
      words: [],
    }
    const out = applyDraft(
      twins,
      edit(twins, (d) => {
        d.phrases[0].text = 'Hvala lijepa'
        d.phrases[1].text = 'Hvala ti'
      }),
      WHEN
    )
    const cards = buildCards([lesson(out.study)])
    expect(cards.map((c) => c.front)).toEqual(['Hvala lijepa', 'Hvala ti'])
    expect(new Set(cards.map((c) => c.id)).size).toBe(2)
    // One of them inherits the old card's progress.
    expect(cards[0].id).toBe(ids(twins)[0])
  })
})
