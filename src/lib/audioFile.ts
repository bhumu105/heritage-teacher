// Checks for sound files a family adds from a phone or computer (voice notes,
// voice memos, old recordings). Pure, so it's testable.
//
// A file is kept exactly as it is: no re-encoding, so nothing of the voice is
// lost. That means it must already be in a format the speech-to-text service
// reads, and small enough for it.

/** The speech-to-text service refuses anything larger. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024
/** Long files risk timing out while being written down. */
export const MAX_UPLOAD_SECONDS = 30 * 60
/** Each file is a paid transcription; keep one sitting sensible. */
export const MAX_FILES_AT_ONCE = 20
/** How many leading bytes `checkAudioFile` wants to look at. */
export const SNIFF_BYTES = 16

export type AudioFormat = 'ogg' | 'mp3' | 'wav' | 'flac' | 'mp4' | 'webm'

/** How each format is stored: the extension tells the transcriber what it is. */
const STORED_AS: Record<AudioFormat, { extension: string; contentType: string }> = {
  ogg: { extension: 'ogg', contentType: 'audio/ogg' },
  mp3: { extension: 'mp3', contentType: 'audio/mpeg' },
  wav: { extension: 'wav', contentType: 'audio/wav' },
  flac: { extension: 'flac', contentType: 'audio/flac' },
  mp4: { extension: 'm4a', contentType: 'audio/mp4' },
  webm: { extension: 'webm', contentType: 'audio/webm' },
}

/** Used only when the file's first bytes don't settle it. */
const BY_EXTENSION: Record<string, AudioFormat> = {
  opus: 'ogg', // WhatsApp voice notes
  ogg: 'ogg',
  oga: 'ogg',
  mp3: 'mp3',
  mpga: 'mp3',
  wav: 'wav',
  wave: 'wav',
  flac: 'flac',
  m4a: 'mp4',
  mp4: 'mp4',
  webm: 'webm',
  weba: 'webm',
}

export const ACCEPTED_SUMMARY = 'MP3, M4A, WAV, OGG, FLAC or a WhatsApp voice note (.opus)'

/** For the file picker. Extensions are listed because phones often give voice notes no type. */
export const FILE_INPUT_ACCEPT =
  'audio/*,.opus,.ogg,.oga,.mp3,.mpga,.wav,.flac,.m4a,.mp4,.webm,.weba'

export type FileCheck =
  | { ok: true; format: AudioFormat; extension: string; contentType: string }
  | { ok: false; reason: string }

function ascii(head: Uint8Array, offset: number, text: string): boolean {
  if (head.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (head[offset + i] !== text.charCodeAt(i)) return false
  }
  return true
}

/**
 * Reads the format from the file's first bytes. Returns the format, the name
 * of a sound format that can't be added, or null when the bytes don't say.
 */
export function sniffAudioFormat(head: Uint8Array): AudioFormat | { unsupported: string } | null {
  if (ascii(head, 0, 'OggS')) return 'ogg'
  if (ascii(head, 0, 'RIFF') && ascii(head, 8, 'WAVE')) return 'wav'
  if (ascii(head, 0, 'fLaC')) return 'flac'
  if (ascii(head, 4, 'ftyp')) return 'mp4'
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return 'webm'
  }
  if (ascii(head, 0, 'ID3')) return 'mp3'
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) {
    // An MPEG audio frame. Layer bits 00 mean raw AAC, which isn't MP3.
    return (head[1] & 0x06) === 0 ? { unsupported: 'AAC' } : 'mp3'
  }
  if (ascii(head, 0, '#!AMR')) return { unsupported: 'AMR' }
  if (ascii(head, 0, 'caff')) return { unsupported: 'CAF' }
  if (ascii(head, 0, 'FORM') && (ascii(head, 8, 'AIFF') || ascii(head, 8, 'AIFC'))) {
    return { unsupported: 'AIFF' }
  }
  return null
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
}

/** 640 KB, 3.2 MB, 31 MB */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

/**
 * Can this file be added? `head` is its first SNIFF_BYTES bytes. The bytes win
 * over the name, because phones rename and mislabel voice notes freely.
 */
export function checkAudioFile(file: { name: string; size: number }, head: Uint8Array): FileCheck {
  if (file.size === 0) return { ok: false, reason: 'This file is empty.' }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      reason: `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_UPLOAD_BYTES)}, so cut it into shorter parts first.`,
    }
  }

  const sniffed = sniffAudioFormat(head)
  if (typeof sniffed === 'string') return { ok: true, format: sniffed, ...STORED_AS[sniffed] }
  if (sniffed) {
    return {
      ok: false,
      reason: `${sniffed.unsupported} recordings can't be added. Save it as ${ACCEPTED_SUMMARY}.`,
    }
  }

  const ext = extensionOf(file.name)
  const byName = BY_EXTENSION[ext]
  if (byName) return { ok: true, format: byName, ...STORED_AS[byName] }
  return {
    ok: false,
    reason: ext
      ? `“.${ext}” files can't be added. Use ${ACCEPTED_SUMMARY}.`
      : `This doesn't look like a sound recording. Use ${ACCEPTED_SUMMARY}.`,
  }
}

/** Why a recording of this length can't be added, or null. Unknown length is allowed. */
export function durationProblem(seconds: number | null): string | null {
  if (seconds == null || seconds <= MAX_UPLOAD_SECONDS) return null
  return `This recording is ${Math.round(seconds / 60)} minutes long. The limit is ${MAX_UPLOAD_SECONDS / 60} minutes, so cut it into shorter parts first.`
}

/** Tells the same file apart when it is picked twice. */
export function fileKey(file: { name: string; size: number; lastModified?: number }): string {
  return `${file.name}:${file.size}:${file.lastModified ?? 0}`
}
