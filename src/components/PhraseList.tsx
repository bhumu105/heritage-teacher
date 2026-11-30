import { Languages, Play, Volume2 } from 'lucide-react'
import { useClipPlayer } from '@/hooks/useLessonAudio'
import { usePersistentState } from '@/hooks/usePersistentState'
import { isTimed } from '@/lib/study'
import type { LessonStudy } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Props {
  study: LessonStudy
  /** Local URL of the lesson audio, or null when there's none (yet). */
  audioUrl: string | null
}

/**
 * The lesson, phrase by phrase. Tapping a phrase replays just that part of
 * the recording in the teacher's own voice; key words below jump to the
 * phrase they come from.
 */
export function PhraseList({ study, audioUrl }: Props) {
  const { play, stop, playingId } = useClipPlayer(audioUrl)
  const [showEnglish, setShowEnglish] = usePersistentState('lesson.showEnglish', true)
  const timed = isTimed(study)
  const canPlay = audioUrl != null

  function toggle(id: string, start: number | null, end: number | null) {
    if (playingId === id) {
      stop()
      return
    }
    void play({ id, start, end })
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground font-sans">
          Phrase by phrase
        </h2>
        <button
          type="button"
          onClick={() => setShowEnglish((v) => !v)}
          aria-pressed={showEnglish}
          className={cn(
            'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors',
            showEnglish
              ? 'border-accent/40 bg-accent/10 text-foreground'
              : 'border-border text-muted-foreground hover:bg-muted'
          )}
        >
          <Languages className="h-4 w-4" />
          {showEnglish ? 'English on' : 'English off'}
        </button>
      </div>

      {canPlay && !timed && (
        <p className="text-sm text-muted-foreground">
          This lesson has no phrase timings, so each phrase plays the whole recording.
        </p>
      )}

      <ol className="space-y-1.5">
        {study.phrases.map((p, i) => {
          const id = `p${i}`
          const playing = playingId === id
          const content = (
            <>
              <span
                className={cn(
                  'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors',
                  playing
                    ? 'bg-accent text-accent-foreground'
                    : canPlay
                      ? 'bg-muted text-foreground group-hover:bg-accent/15'
                      : 'bg-muted text-muted-foreground'
                )}
                aria-hidden
              >
                {playing ? (
                  <Volume2 className="h-4 w-4 animate-pulse" />
                ) : canPlay ? (
                  <Play className="ml-0.5 h-4 w-4" />
                ) : (
                  i + 1
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xl leading-snug">{p.text}</span>
                {showEnglish && p.translation && (
                  <span className="mt-1 block italic text-muted-foreground">{p.translation}</span>
                )}
              </span>
            </>
          )
          return (
            <li key={id}>
              {canPlay ? (
                <button
                  type="button"
                  onClick={() => toggle(id, p.start, p.end)}
                  aria-label={`${playing ? 'Stop' : 'Play'} phrase ${i + 1}: ${p.text}`}
                  className={cn(
                    'group flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors',
                    playing ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-muted/70'
                  )}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-start gap-3 p-3">{content}</div>
              )}
            </li>
          )
        })}
      </ol>

      {study.words.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground font-sans">
            Key words
          </h3>
          <ul className="flex flex-wrap gap-2">
            {study.words.map((w, i) => {
              const phrase = study.phrases[w.phrase]
              const id = `w${i}`
              const playing = playingId === id
              return (
                <li key={id}>
                  <button
                    type="button"
                    disabled={!canPlay}
                    onClick={() => phrase && toggle(id, phrase.start, phrase.end)}
                    title={canPlay ? 'Hear it in context' : undefined}
                    className={cn(
                      'flex items-baseline gap-2 rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-default',
                      playing
                        ? 'border-accent bg-accent/10'
                        : 'border-border bg-card enabled:hover:border-accent/50'
                    )}
                  >
                    <span className="font-semibold">{w.term}</span>
                    <span className="text-sm text-muted-foreground">{w.meaning}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
