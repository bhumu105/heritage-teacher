// Words for the things that go wrong while a recording is being turned into a
// lesson. Pure, so it's testable.

/**
 * Turns the body of a failed `transcribe` call into something the person at
 * the screen can act on. `body` is whatever came back: usually JSON like
 * `{ "error": "whisper_failed", "detail": "…" }`, sometimes plain text.
 */
export function describeTranscribeError(body: string | null | undefined): string {
  const raw = (body ?? '').trim()
  let code = ''
  let detail = ''
  try {
    const parsed = JSON.parse(raw) as { error?: unknown; detail?: unknown }
    if (typeof parsed.error === 'string') code = parsed.error
    if (typeof parsed.detail === 'string') detail = parsed.detail
  } catch {
    // not JSON: judge the text itself below
  }

  switch (code) {
    case 'no_record_consent':
      return 'Recording is paused because consent was withdrawn. It can be given again in Family settings.'
    case 'missing_consent_clip':
      return 'The spoken permission for this recording is missing.'
    case 'no_audio':
    case 'download_failed':
      return 'The recording did not finish saving. Try again.'
    case 'session_not_found':
      return 'This recording could not be found. Try again.'
    case 'whisper_failed':
      if (/format|decod|corrupt|unsupported|could not be read/i.test(detail)) {
        return "The speech-to-text service couldn't read this file. Save it as MP3 or M4A and try again."
      }
      if (/too large|maximum|content size/i.test(detail)) {
        return 'This recording is too big for the speech-to-text service. Cut it into shorter parts.'
      }
      return 'The speech-to-text service failed. Try again in a minute.'
    case 'insert_failed':
      return 'The words were written down but the lesson could not be saved. Try again.'
  }

  if (/timeout|timed out|WORKER_LIMIT|wall clock|504|546/i.test(raw)) {
    return 'This recording took too long to write down. Try a shorter one.'
  }
  if (/Failed to send|NetworkError|Failed to fetch|Load failed/i.test(raw)) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return raw ? `Writing it down failed: ${raw}` : 'Writing it down failed. Try again.'
}
