import { useLessonAudio } from '@/hooks/useLessonAudio'

interface Props {
  /** Private-bucket storage path, e.g. `<family_id>/<session_id>/audio.webm`. */
  path: string | null
  className?: string
}

/**
 * Full-recording player. Shares its download with the phrase player on the
 * same page (see useLessonAudio), and handles the "still loading" and "never
 * had a path" states so callers can use it unconditionally.
 */
export function AudioPlayer({ path, className }: Props) {
  const { url, error, loading } = useLessonAudio(path)

  if (!path) {
    return (
      <p className={`text-sm text-muted-foreground ${className ?? ''}`}>
        No audio attached to this lesson.
      </p>
    )
  }
  if (error) {
    return (
      <p className={`text-sm text-red-600 ${className ?? ''}`}>
        Could not load audio: {error}
      </p>
    )
  }
  if (loading || !url) {
    return (
      <p className={`text-sm text-muted-foreground ${className ?? ''}`}>
        Loading audio…
      </p>
    )
  }

  return (
    <audio src={url} controls preload="metadata" className={`w-full ${className ?? ''}`}>
      Your browser does not support audio playback.
    </audio>
  )
}
