import { describe, expect, it } from 'vitest'
import { isTimed, parseStudy } from '@/lib/study'

describe('parseStudy', () => {
  it('rejects anything that is not a study object with phrases', () => {
    expect(parseStudy(null)).toBeNull()
    expect(parseStudy('text')).toBeNull()
    expect(parseStudy({ phrases: 'no' })).toBeNull()
    expect(parseStudy({ phrases: [] })).toBeNull()
    expect(parseStudy({ phrases: [{ text: '   ' }] })).toBeNull()
  })

  it('keeps valid phrases and drops broken ones', () => {
    const study = parseStudy({
      phrases: [
        { text: ' Dobro jutro ', translation: ' Good morning ', start: 0, end: 1.2 },
        { text: 42 },
        null,
        { text: 'Kako si?' },
      ],
    })
    expect(study?.phrases).toEqual([
      { text: 'Dobro jutro', translation: 'Good morning', start: 0, end: 1.2 },
      { text: 'Kako si?', translation: '', start: null, end: null },
    ])
    expect(study?.words).toEqual([])
  })

  it('drops timings that are missing, reversed or not finite', () => {
    const study = parseStudy({
      phrases: [
        { text: 'a', start: 2, end: 1 },
        { text: 'b', start: 1 },
        { text: 'c', start: Number.NaN, end: 3 },
      ],
    })!
    expect(study.phrases.every((p) => p.start === null && p.end === null)).toBe(true)
    expect(isTimed(study)).toBe(false)
  })

  it('validates words and points out-of-range phrase indexes at the first phrase', () => {
    const study = parseStudy({
      phrases: [{ text: 'a' }, { text: 'b' }],
      words: [
        { term: 'x', meaning: 'ex', phrase: 1 },
        { term: 'y', meaning: 'why', phrase: 9 },
        { term: '', meaning: 'empty' },
        { term: 'z' },
      ],
    })!
    expect(study.words).toEqual([
      { term: 'x', meaning: 'ex', phrase: 1 },
      { term: 'y', meaning: 'why', phrase: 0 },
    ])
  })
})
