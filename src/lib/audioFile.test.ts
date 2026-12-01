import { describe, expect, it } from 'vitest'
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_SECONDS,
  checkAudioFile,
  durationProblem,
  extensionOf,
  fileKey,
  formatBytes,
  sniffAudioFormat,
} from '@/lib/audioFile'

function bytes(...parts: (string | number[])[]): Uint8Array {
  const out: number[] = []
  for (const part of parts) {
    if (typeof part === 'string') for (const ch of part) out.push(ch.charCodeAt(0))
    else out.push(...part)
  }
  while (out.length < 16) out.push(0)
  return new Uint8Array(out)
}

const OGG = bytes('OggS')
const WAV = bytes('RIFF', [0x24, 0, 0, 0], 'WAVE')
const M4A = bytes([0, 0, 0, 0x20], 'ftypM4A ')
const WEBM = bytes([0x1a, 0x45, 0xdf, 0xa3])
const MP3_ID3 = bytes('ID3', [4, 0])
const MP3_FRAME = bytes([0xff, 0xfb, 0x90, 0x00])
const AAC = bytes([0xff, 0xf1, 0x50, 0x80])
const UNKNOWN = bytes([1, 2, 3, 4])

describe('sniffAudioFormat', () => {
  it('recognises the formats that can be added', () => {
    expect(sniffAudioFormat(OGG)).toBe('ogg')
    expect(sniffAudioFormat(WAV)).toBe('wav')
    expect(sniffAudioFormat(bytes('fLaC'))).toBe('flac')
    expect(sniffAudioFormat(M4A)).toBe('mp4')
    expect(sniffAudioFormat(WEBM)).toBe('webm')
    expect(sniffAudioFormat(MP3_ID3)).toBe('mp3')
    expect(sniffAudioFormat(MP3_FRAME)).toBe('mp3')
  })

  it('names sound formats that cannot be added', () => {
    expect(sniffAudioFormat(AAC)).toEqual({ unsupported: 'AAC' })
    expect(sniffAudioFormat(bytes('#!AMR\n'))).toEqual({ unsupported: 'AMR' })
    expect(sniffAudioFormat(bytes('caff'))).toEqual({ unsupported: 'CAF' })
    expect(sniffAudioFormat(bytes('FORM', [0, 0, 0, 0], 'AIFF'))).toEqual({ unsupported: 'AIFF' })
  })

  it('returns null when the bytes do not say, or there are too few', () => {
    expect(sniffAudioFormat(UNKNOWN)).toBeNull()
    expect(sniffAudioFormat(new Uint8Array([0x4f, 0x67]))).toBeNull()
    expect(sniffAudioFormat(new Uint8Array())).toBeNull()
  })
})

describe('checkAudioFile', () => {
  it('stores a WhatsApp voice note as ogg, whatever it is called', () => {
    const note = checkAudioFile({ name: 'PTT-20230412-WA0007.opus', size: 48_000 }, OGG)
    expect(note).toEqual({ ok: true, format: 'ogg', extension: 'ogg', contentType: 'audio/ogg' })
  })

  it('stores a phone voice memo as m4a', () => {
    const memo = checkAudioFile({ name: 'New Recording 12.m4a', size: 900_000 }, M4A)
    expect(memo).toMatchObject({ ok: true, extension: 'm4a', contentType: 'audio/mp4' })
  })

  it('trusts the bytes over a wrong or missing extension', () => {
    expect(checkAudioFile({ name: 'voice.bin', size: 10 }, OGG)).toMatchObject({ ok: true, extension: 'ogg' })
    expect(checkAudioFile({ name: 'voice', size: 10 }, WAV)).toMatchObject({ ok: true, extension: 'wav' })
    expect(checkAudioFile({ name: 'song.mp3', size: 10 }, M4A)).toMatchObject({ ok: true, extension: 'm4a' })
  })

  it('falls back to the extension when the bytes are unclear', () => {
    expect(checkAudioFile({ name: 'Baka.MP3', size: 10 }, UNKNOWN)).toMatchObject({ ok: true, extension: 'mp3' })
    expect(checkAudioFile({ name: 'note.opus', size: 10 }, UNKNOWN)).toMatchObject({ ok: true, extension: 'ogg' })
  })

  it('refuses empty and oversized files, saying how big they are', () => {
    expect(checkAudioFile({ name: 'a.mp3', size: 0 }, MP3_ID3)).toEqual({ ok: false, reason: 'This file is empty.' })
    const big = checkAudioFile({ name: 'a.mp3', size: 31 * 1024 * 1024 }, MP3_ID3)
    expect(big.ok).toBe(false)
    expect(big).toMatchObject({ reason: expect.stringMatching(/31 MB.*25 MB/) })
    expect(checkAudioFile({ name: 'a.mp3', size: MAX_UPLOAD_BYTES }, MP3_ID3).ok).toBe(true)
  })

  it('refuses sound formats the transcriber cannot read, by name', () => {
    const aac = checkAudioFile({ name: 'clip.aac', size: 10 }, AAC)
    expect(aac).toMatchObject({ ok: false, reason: expect.stringMatching(/^AAC recordings can't be added/) })
  })

  it('refuses things that are not sound recordings', () => {
    expect(checkAudioFile({ name: 'photo.jpg', size: 10 }, UNKNOWN)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/“\.jpg” files can't be added/),
    })
    expect(checkAudioFile({ name: 'README', size: 10 }, UNKNOWN)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/doesn't look like a sound recording/),
    })
  })
})

describe('small helpers', () => {
  it('reads extensions', () => {
    expect(extensionOf('a.b.OPUS')).toBe('opus')
    expect(extensionOf('noext')).toBe('')
    expect(extensionOf('.hidden')).toBe('')
    expect(extensionOf('trailing.')).toBe('')
  })

  it('formats sizes for people', () => {
    expect(formatBytes(300)).toBe('1 KB')
    expect(formatBytes(640 * 1024)).toBe('640 KB')
    expect(formatBytes(3.2 * 1024 * 1024)).toBe('3.2 MB')
    expect(formatBytes(31 * 1024 * 1024)).toBe('31 MB')
  })

  it('allows unknown and short lengths, refuses very long ones', () => {
    expect(durationProblem(null)).toBeNull()
    expect(durationProblem(MAX_UPLOAD_SECONDS)).toBeNull()
    expect(durationProblem(42 * 60)).toMatch(/42 minutes long.*30 minutes/)
  })

  it('tells files apart by name, size and date', () => {
    const a = { name: 'a.opus', size: 10, lastModified: 1 }
    expect(fileKey(a)).toBe(fileKey({ ...a }))
    expect(fileKey(a)).not.toBe(fileKey({ ...a, size: 11 }))
    expect(fileKey(a)).not.toBe(fileKey({ ...a, lastModified: 2 }))
  })
})
