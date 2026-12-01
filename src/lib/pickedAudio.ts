// Browser side of adding a sound file: read it, check it, and find its length.
// The rules themselves live in audioFile.ts (pure, tested).

import { SNIFF_BYTES, checkAudioFile, durationProblem } from '@/lib/audioFile'

export interface PickedAudio {
  name: string
  size: number
  /** The file's bytes, untouched, labelled with the type it will be stored as. */
  blob: Blob
  extension: string
  /** Whole seconds, or null when this browser can't tell. */
  durationSeconds: number | null
  /** Local URL for previewing. The caller revokes it when done. */
  url: string
}

export type Inspection = { ok: true; audio: PickedAudio } | { ok: false; reason: string }

/** How long we wait for a browser to read a file's length before giving up. */
const DURATION_TIMEOUT_MS = 4000

/** The length of a local audio URL in seconds, or null if it can't be read. */
export function readDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const el = new Audio()
    let settled = false
    const finish = (value: number | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      el.removeAttribute('src')
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), DURATION_TIMEOUT_MS)
    el.preload = 'metadata'
    el.onloadedmetadata = () =>
      finish(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null)
    el.onerror = () => finish(null)
    el.src = url
  })
}

/** Checks a picked file and prepares it for preview and upload. */
export async function inspectAudioFile(file: File): Promise<Inspection> {
  let head: Uint8Array
  try {
    head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())
  } catch {
    return { ok: false, reason: 'This file could not be read. Try choosing it again.' }
  }
  const check = checkAudioFile(file, head)
  if (!check.ok) return check

  const blob = file.slice(0, file.size, check.contentType)
  const url = URL.createObjectURL(blob)
  const seconds = await readDuration(url)
  const tooLong = durationProblem(seconds)
  if (tooLong) {
    URL.revokeObjectURL(url)
    return { ok: false, reason: tooLong }
  }
  return {
    ok: true,
    audio: {
      name: file.name,
      size: file.size,
      blob,
      extension: check.extension,
      durationSeconds: seconds == null ? null : Math.max(1, Math.round(seconds)),
      url,
    },
  }
}
