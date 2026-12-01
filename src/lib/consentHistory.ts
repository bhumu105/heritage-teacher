// Plain-language wording for the consent history. Pure, so it's testable.

import type { ConsentEvent, ConsentSource, UUID } from '@/lib/types'

const HOW: Record<ConsentSource, string> = {
  'paper-signed': 'confirmed that a signed paper form exists',
  'verbal-clip': 'spoken on a recording',
  'app-checkbox': 'ticked in the app',
}

export interface HistoryLine {
  /** What happened, e.g. "Consent to record given". */
  title: string
  /** Extra detail, e.g. how it was given or what was deleted. */
  detail: string | null
  /** "you", "a family member", or null when unknown. */
  who: string | null
  tone: 'given' | 'withdrawn' | 'erased'
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function describeEvent(event: ConsentEvent, viewerId: UUID | null): HistoryLine {
  const who = !event.actor ? null : event.actor === viewerId ? 'you' : 'a family member'

  if (event.kind === 'erased') {
    const d = event.details ?? {}
    const files = typeof d.files === 'number' ? d.files : null
    if (d.what === 'lesson') {
      return {
        title: 'A lesson was permanently deleted',
        detail: files != null ? `${plural(files, 'audio file', 'audio files')} removed` : null,
        who,
        tone: 'erased',
      }
    }
    const sessions = typeof d.sessions === 'number' ? d.sessions : null
    return {
      title: 'All recordings were permanently deleted',
      detail:
        sessions != null && files != null
          ? `${plural(sessions, 'recording session', 'recording sessions')}, ${plural(files, 'audio file', 'audio files')} removed`
          : null,
      who,
      tone: 'erased',
    }
  }

  // Only "record" is enforced by the app; name the others plainly if present.
  const what =
    event.scope === 'record' || event.scope == null ? 'Consent to record' : `Consent (${event.scope})`

  if (event.kind === 'withdrawn') {
    return { title: `${what} withdrawn`, detail: null, who, tone: 'withdrawn' }
  }
  return {
    title: `${what} given`,
    detail: event.granted_via ? HOW[event.granted_via] : null,
    who,
    tone: 'given',
  }
}
