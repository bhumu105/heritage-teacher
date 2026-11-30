import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Loader2, Pause, Play } from 'lucide-react'
import { useLessonAudio } from '@/hooks/useLessonAudio'
import { claimAudio, onAudioClaim } from '@/lib/audioBus'
import { formatSeconds } from '@/lib/format'
import { cn } from '@/lib/utils'

interface Props {
  /** Private-bucket storage path, e.g. `<family_id>/<session_id>/audio.webm`. */
  path: string | null
  /** e.g. "Baka Ana" — used in the label. */
  speaker?: string
  className?: string
}

/**
 * Full-recording player in the app's own style (the browser's default audio
 * bar looks different on every device). Shares its download with the phrase
 * player on the same page (see useLessonAudio).
 */
export function AudioPlayer({ path, speaker, className }: Props) {
  const { url, error, loading } = useLessonAudio(path)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fixingDurationRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  // Stop when another player (a phrase clip) starts.
  useEffect(() => {
    const self = audioRef
    return onAudioClaim(self, () => audioRef.current?.pause())
  }, [])

  if (!path) {
    return (
      <p className={cn('text-sm text-muted-foreground', className)}>
        This lesson has no recording attached.
      </p>
    )
  }
  if (error) {
    return (
      <p className={cn('rounded-2xl border border-border bg-card p-4 text-sm text-red-600', className)}>
        Could not load the recording: {error}
      </p>
    )
  }

  function toggle() {
    const el = audioRef.current
    if (!el) return
    if (el.paused) {
      claimAudio(audioRef)
      void el.play()
    } else {
      el.pause()
    }
  }

  const ready = !loading && url != null
  const pct = duration > 0 ? (time / duration) * 100 : 0

  return (
    <div className={cn('flex items-center gap-4 rounded-2xl border border-border bg-card p-3 pr-5 shadow-sm', className)}>
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            if (!fixingDurationRef.current) setTime(e.currentTarget.currentTime)
          }}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget
            // Browser recordings (webm) often report an infinite duration
            // until they've been scanned once; a far seek forces that scan.
            if (Number.isFinite(el.duration)) setDuration(el.duration)
            else {
              fixingDurationRef.current = true
              el.currentTime = 1e7
            }
          }}
          onDurationChange={(e) => {
            const el = e.currentTarget
            if (!Number.isFinite(el.duration)) return
            setDuration(el.duration)
            if (fixingDurationRef.current) {
              fixingDurationRef.current = false
              el.currentTime = 0
            }
          }}
        />
      )}

      <button
        type="button"
        onClick={toggle}
        disabled={!ready}
        aria-label={playing ? 'Pause' : `Play the whole recording${speaker ? ` of ${speaker}` : ''}`}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-sm transition active:scale-95 disabled:opacity-60"
      >
        {!ready ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : playing ? (
          <Pause className="h-5 w-5 fill-current" />
        ) : (
          <Play className="ml-0.5 h-5 w-5 fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {speaker ? `${speaker}'s recording` : 'The whole recording'}
        </p>
        <div className="flex items-center gap-3">
          <input
            type="range"
            className="scrubber min-w-0 flex-1"
            min={0}
            max={duration || 0}
            step={0.05}
            value={Math.min(time, duration || 0)}
            disabled={!ready || duration === 0}
            onChange={(e) => {
              const t = Number(e.target.value)
              setTime(t)
              if (audioRef.current) audioRef.current.currentTime = t
            }}
            aria-label="Position in the recording"
            aria-valuetext={`${formatSeconds(Math.floor(time))} of ${formatSeconds(Math.floor(duration))}`}
            style={{ '--progress': `${pct}%` } as CSSProperties}
          />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {formatSeconds(Math.floor(time))} / {duration ? formatSeconds(Math.floor(duration)) : '–:––'}
          </span>
        </div>
      </div>
    </div>
  )
}
