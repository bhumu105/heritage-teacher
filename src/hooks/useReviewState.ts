import { useCallback, useEffect, useRef, useState } from 'react'
import {
  loadReviewState,
  mergeStates,
  sameState,
  saveReviewState,
  type ReviewState,
} from '@/lib/review'
import { syncReviewState } from '@/lib/reviewSync'

/**
 * - `pending`: not synced yet this visit (or a change is waiting to go up)
 * - `synced`: this device and the server hold the same progress
 * - `offline`: the server couldn't be reached; progress is safe on this
 *   device and syncs on the next successful attempt
 */
export type SyncStatus = 'pending' | 'synced' | 'offline'

const PUSH_DELAY_MS = 2000

/**
 * The learner's flashcard progress, kept in this browser and synced to their
 * account so it follows them across devices. Local-first: reviews save
 * instantly on the device; the server copy is merged in on load and updated
 * shortly after each change, when the tab is hidden, and when back online.
 */
export function useReviewState(userId: string | null | undefined) {
  const [state, setState] = useState<ReviewState>(() => loadReviewState(userId))
  const [status, setStatus] = useState<SyncStatus>('pending')
  const stateRef = useRef<ReviewState | null>(null)
  const dirtyRef = useRef(false)
  const inFlightRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const syncRef = useRef<(() => Promise<void>) | null>(null)

  /** (Re)start the countdown to the next sync. */
  const schedule = useCallback((delayMs: number) => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void syncRef.current?.(), delayMs)
  }, [])

  const sync = useCallback(async () => {
    if (!userId || inFlightRef.current) return
    inFlightRef.current = true
    const sent = stateRef.current ?? loadReviewState(userId)
    dirtyRef.current = false
    const merged = await syncReviewState(userId, sent)
    inFlightRef.current = false

    if (!merged) {
      dirtyRef.current = true
      setStatus('offline')
      return
    }
    // Reviews made while the request was in flight must survive.
    const current = stateRef.current ?? sent
    const latest = mergeStates(merged, current)
    stateRef.current = latest
    saveReviewState(userId, latest)
    setState(latest)
    if (dirtyRef.current || !sameState(latest, merged)) {
      dirtyRef.current = true
      setStatus('pending')
      schedule(PUSH_DELAY_MS)
    } else {
      setStatus('synced')
    }
  }, [userId, schedule])

  useEffect(() => {
    syncRef.current = sync
  }, [sync])

  // Load + first sync whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) return
    stateRef.current = loadReviewState(userId)
    schedule(0)
  }, [userId, schedule])

  // Flush pending changes when leaving the page, hiding the tab, or reconnecting.
  useEffect(() => {
    const flush = () => {
      if (dirtyRef.current) void syncRef.current?.()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', flush)
    const timer = timerRef
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', flush)
      clearTimeout(timer.current)
      flush()
    }
  }, [])

  /** Apply a change (e.g. a grade): saved locally now, synced shortly after. */
  const update = useCallback(
    (change: (prev: ReviewState) => ReviewState) => {
      const next = change(stateRef.current ?? loadReviewState(userId))
      stateRef.current = next
      saveReviewState(userId, next)
      setState(next)
      if (!userId) return
      dirtyRef.current = true
      setStatus('pending')
      schedule(PUSH_DELAY_MS)
    },
    [userId, schedule]
  )

  return { state, update, status }
}
