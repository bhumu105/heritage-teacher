import { useCallback, useState } from 'react'

const PREFIX = 'heritage-teacher:pref:'

/**
 * useState that remembers its value in localStorage — for small per-device
 * preferences like "show English" or playback speed. Falls back to plain
 * state when storage is unavailable (private mode, blocked cookies).
 */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      return raw == null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        try {
          localStorage.setItem(PREFIX + key, JSON.stringify(resolved))
        } catch {
          // ignore — preference just won't survive a reload
        }
        return resolved
      })
    },
    [key]
  )

  return [value, set] as const
}
