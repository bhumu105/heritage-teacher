import { describe, expect, it } from 'vitest'
import { describeTranscribeError } from '@/lib/pipelineErrors'

describe('describeTranscribeError', () => {
  it('explains withdrawn consent', () => {
    expect(describeTranscribeError('{"error":"no_record_consent"}')).toMatch(/consent was withdrawn/)
  })

  it('explains a file the transcriber cannot read', () => {
    const body = JSON.stringify({ error: 'whisper_failed', detail: 'Invalid file format. Supported formats: …' })
    expect(describeTranscribeError(body)).toMatch(/couldn't read this file/)
  })

  it('explains a file that is too big', () => {
    const body = JSON.stringify({ error: 'whisper_failed', detail: 'Maximum content size limit exceeded' })
    expect(describeTranscribeError(body)).toMatch(/too big/)
  })

  it('falls back to a generic line for other transcriber failures', () => {
    expect(describeTranscribeError('{"error":"whisper_failed","detail":"rate limited"}')).toMatch(/Try again in a minute/)
  })

  it('recognises timeouts and lost connections in plain text', () => {
    expect(describeTranscribeError('upstream request timeout')).toMatch(/took too long/)
    expect(describeTranscribeError('Failed to send a request to the Edge Function')).toMatch(/Could not reach the server/)
  })

  it('never returns an empty message', () => {
    expect(describeTranscribeError('')).toBe('Writing it down failed. Try again.')
    expect(describeTranscribeError(null)).toBe('Writing it down failed. Try again.')
    expect(describeTranscribeError('{"error":"something_new"}')).toMatch(/something_new/)
  })
})
