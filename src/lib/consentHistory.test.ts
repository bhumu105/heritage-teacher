import { describe, expect, it } from 'vitest'
import { describeEvent } from '@/lib/consentHistory'
import type { ConsentEvent } from '@/lib/types'

function event(extra: Partial<ConsentEvent>): ConsentEvent {
  return {
    id: 'e',
    family_id: 'f',
    teacher_id: 't',
    kind: 'granted',
    scope: 'record',
    granted_via: 'paper-signed',
    actor: 'me',
    details: null,
    created_at: '2026-12-01T10:00:00Z',
    ...extra,
  }
}

describe('describeEvent', () => {
  it('says how consent was given and by whom, without claiming proof', () => {
    const line = describeEvent(event({}), 'me')
    expect(line).toEqual({
      title: 'Consent to record given',
      detail: 'confirmed that a signed paper form exists',
      who: 'you',
      tone: 'given',
    })
  })

  it('distinguishes another family member from the viewer', () => {
    expect(describeEvent(event({ kind: 'withdrawn' }), 'someone-else')).toMatchObject({
      title: 'Consent to record withdrawn',
      who: 'a family member',
      tone: 'withdrawn',
    })
  })

  it('leaves "who" empty for entries from before the history existed', () => {
    expect(describeEvent(event({ actor: null }), 'me').who).toBeNull()
  })

  it('describes erasing everything with counts', () => {
    const line = describeEvent(
      event({ kind: 'erased', scope: null, granted_via: null, details: { what: 'all', sessions: 3, files: 6 } }),
      'me'
    )
    expect(line.title).toBe('All recordings were permanently deleted')
    expect(line.detail).toBe('3 recording sessions, 6 audio files removed')
    expect(line.tone).toBe('erased')
  })

  it('describes erasing a single lesson', () => {
    const line = describeEvent(
      event({ kind: 'erased', scope: null, granted_via: null, details: { what: 'lesson', sessions: 1, files: 1 } }),
      'me'
    )
    expect(line.title).toBe('A lesson was permanently deleted')
    expect(line.detail).toBe('1 audio file removed')
  })

  it('names unenforced scopes plainly if they ever appear', () => {
    expect(describeEvent(event({ scope: 'archive' }), 'me').title).toBe('Consent (archive) given')
  })
})
