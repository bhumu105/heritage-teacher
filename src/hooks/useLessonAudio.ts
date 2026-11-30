import { useCallback, useEffect, useRef, useState } from 'react'
import { claimAudio, onAudioClaim } from '@/lib/audioBus'
import { createSignedAudioUrl } from '@/lib/lessons'

// Lesson audio is downloaded once per page load and played from a local blob
// URL. Browsers can't reliably seek inside MediaRecorder webm files streamed
// over HTTP (no cue index), but seeking a local blob works, and that's what
// phrase-by-phrase playback needs. Lessons are short, so the cost is small.
const cache = new Map<string, Promise<string>>()

export function loadLessonAudio(path: string): Promise<string> {
  let pending = cache.get(path)
  if (!pending) {
    pending = (async () => {
      const { url, error } = await createSignedAudioUrl(path)
      if (error || !url) throw new Error(error ?? 'No audio available')
      if (url.startsWith('blob:')) return url
      const resp = await fetch(url)
      if (!resp.ok) throw new Error(`Audio download failed (${resp.status})`)
      return URL.createObjectURL(await resp.blob())
    })()
    pending.catch(() => cache.delete(path))
    cache.set(path, pending)
  }
  return pending
}

/** Resolves a lesson's private storage path to a playable local URL. */
export function useLessonAudio(path: string | null) {
  const [state, setState] = useState<{
    path: string | null
    url: string | null
    error: string | null
  }>({ path: null, url: null, error: null })

  useEffect(() => {
    if (!path) return
    let active = true
    loadLessonAudio(path).then(
      (url) => active && setState({ path, url, error: null }),
      (e: unknown) =>
        active && setState({ path, url: null, error: e instanceof Error ? e.message : String(e) })
    )
    return () => {
      active = false
    }
  }, [path])

  const current = state.path === path
  return {
    url: current ? state.url : null,
    error: current ? state.error : null,
    loading: path != null && (!current || (!state.url && !state.error)),
  }
}

export interface PlayOptions {
  /** Identifies what is playing, e.g. a phrase index, for highlighting. */
  id?: string
  start?: number | null
  end?: number | null
  rate?: number
  /** Repeat with a short pause between, until stop() or another play(). */
  loop?: boolean
}

// Whisper's segment edges are tight; a little padding avoids clipped words.
const LEAD_IN = 0.1
const TAIL = 0.25
const LOOP_GAP_MS = 900

function waitFor(el: HTMLMediaElement, event: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      el.removeEventListener(event, done)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    el.addEventListener(event, done)
  })
}

async function seek(el: HTMLMediaElement, t: number) {
  if (el.readyState < HTMLMediaElement.HAVE_METADATA) {
    await waitFor(el, 'loadedmetadata', 5000)
  }
  if (Math.abs(el.currentTime - t) < 0.02) return
  const seeked = waitFor(el, 'seeked', 2000)
  el.currentTime = t
  await seeked
}

/**
 * Plays slices of one audio source. play() resolves when the clip finishes
 * (or is interrupted), so callers can chain "teacher, then you" playback.
 */
export function useClipPlayer(src: string | null) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const tokenRef = useRef(0)
  const rafRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [playingId, setPlayingId] = useState<string | null>(null)

  const halt = useCallback(() => {
    tokenRef.current++
    cancelAnimationFrame(rafRef.current)
    clearTimeout(timerRef.current)
    audioRef.current?.pause()
  }, [])

  useEffect(() => {
    const el = new Audio()
    el.preload = 'auto'
    audioRef.current = el
    const tokens = tokenRef
    const raf = rafRef
    const timer = timerRef
    return () => {
      tokens.current++
      cancelAnimationFrame(raf.current)
      clearTimeout(timer.current)
      el.pause()
      el.removeAttribute('src')
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    halt()
    setPlayingId(null)
    if (src) {
      el.src = src
      el.load()
    } else {
      el.removeAttribute('src')
    }
  }, [src, halt])

  const stop = useCallback(() => {
    halt()
    setPlayingId(null)
  }, [halt])

  // Stop when another player (e.g. the full-lesson player) starts.
  useEffect(() => onAudioClaim(tokenRef, stop), [stop])

  const play = useCallback(
    async ({ id = 'clip', start = null, end = null, rate = 1, loop = false }: PlayOptions = {}) => {
      const el = audioRef.current
      if (!el || !src) return
      halt()
      claimAudio(tokenRef)
      const token = tokenRef.current
      const from = start != null ? Math.max(0, start - LEAD_IN) : 0
      const until = end != null ? end + TAIL : null

      el.playbackRate = rate
      el.preservesPitch = true
      setPlayingId(id)
      await seek(el, from)
      if (token !== tokenRef.current) return

      await new Promise<void>((resolve) => {
        const finish = () => {
          cancelAnimationFrame(rafRef.current)
          if (token === tokenRef.current) setPlayingId(null)
          resolve()
        }
        // Poll once per frame, but switch to a precise timer for the last
        // stretch: frames can be coarse (or throttled), and overshooting the
        // end bleeds the start of the next phrase into this one.
        const schedule = () => {
          const msLeft =
            until != null ? ((until - el.currentTime) / el.playbackRate) * 1000 : Infinity
          if (msLeft <= 300) timerRef.current = setTimeout(tick, Math.max(0, msLeft))
          else rafRef.current = requestAnimationFrame(tick)
        }
        const tick = () => {
          if (token !== tokenRef.current) return resolve()
          // Within 15 ms counts as the end; timers rarely land exactly on it.
          const reachedEnd = el.ended || (until != null && el.currentTime >= until - 0.015)
          if (reachedEnd) {
            el.pause()
            if (!loop) return finish()
            timerRef.current = setTimeout(async () => {
              if (token !== tokenRef.current) return resolve()
              await seek(el, from)
              if (token !== tokenRef.current) return resolve()
              el.play().then(schedule, finish)
            }, LOOP_GAP_MS)
            return
          }
          if (el.paused) return finish()
          schedule()
        }
        el.play().then(schedule, finish)
      })
    },
    [src, halt]
  )

  return { play, stop, playingId, ready: src != null }
}
