import { useId } from 'react'
import { Play, Trash2, Undo2, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useClipPlayer } from '@/hooks/useLessonAudio'
import { wordGoesWithPhrase, type PhraseDraft, type StudyDraft, type WordDraft } from '@/lib/studyEdit'
import type { LessonStudy } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Props {
  /** The study the draft was made from; gives each phrase its place in the audio. */
  study: LessonStudy
  draft: StudyDraft
  onChange: (draft: StudyDraft) => void
  /** Local URL of the lesson audio, or null when there's none. */
  audioUrl: string | null
  /** Language of the recording, for the text fields. */
  languageCode: string
  disabled?: boolean
}

const FIELD_LABEL = 'mb-1 block font-sans text-xs font-semibold uppercase tracking-wide text-muted-foreground'

/**
 * Correct the lesson one phrase at a time: hear what was actually said, then
 * fix the written words or the English next to it. Nothing is rebuilt, so
 * timings and flashcard progress are kept.
 */
export function StudyEditor({ study, draft, onChange, audioUrl, languageCode, disabled }: Props) {
  const { play, stop, playingId } = useClipPlayer(audioUrl)
  const uid = useId()
  const canPlay = audioUrl != null
  const lang = languageCode && languageCode !== 'unknown' ? languageCode : undefined

  function setPhrase(index: number, patch: Partial<PhraseDraft>) {
    onChange({
      ...draft,
      phrases: draft.phrases.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    })
  }

  function setWord(index: number, patch: Partial<WordDraft>) {
    onChange({
      ...draft,
      words: draft.words.map((w, i) => (i === index ? { ...w, ...patch } : w)),
    })
  }

  function toggle(id: string, start: number | null, end: number | null) {
    if (playingId === id) {
      stop()
      return
    }
    void play({ id, start, end })
  }

  // The recording's language is not the keyboard's language: don't let the
  // phone "correct" it.
  const heritageField = {
    lang,
    dir: 'auto' as const,
    spellCheck: false,
    autoCorrect: 'off',
    autoCapitalize: 'none',
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Fix it phrase by phrase
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {canPlay
              ? 'Play each phrase, then correct the words or the English beside it.'
              : 'Correct the words or the English for each phrase.'}{' '}
            Flashcards keep their progress.
          </p>
        </div>

        <ol className="space-y-3">
          {study.phrases.map((phrase, i) => {
            const d = draft.phrases[i]
            if (!d) return null
            const id = `p${i}`
            const playing = playingId === id
            const textId = `${uid}-p${i}-text`
            const englishId = `${uid}-p${i}-en`

            if (d.removed) {
              return (
                <li
                  key={id}
                  className="flex items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-2"
                >
                  <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                    <span className="font-medium">Phrase {i + 1} will be removed: </span>
                    <span className="line-through">{phrase.text}</span>
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPhrase(i, { removed: false })}
                    disabled={disabled}
                  >
                    <Undo2 /> Keep it
                  </Button>
                </li>
              )
            }

            return (
              <li key={id} className="rounded-2xl border border-border bg-card p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {canPlay && (
                      <button
                        type="button"
                        onClick={() => toggle(id, phrase.start, phrase.end)}
                        aria-label={`${playing ? 'Stop' : 'Play'} phrase ${i + 1}`}
                        className={cn(
                          'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors',
                          playing
                            ? 'bg-accent text-accent-foreground'
                            : 'bg-muted text-foreground hover:bg-accent/15'
                        )}
                      >
                        {playing ? (
                          <Volume2 className="h-4 w-4 animate-pulse" />
                        ) : (
                          <Play className="ml-0.5 h-4 w-4" />
                        )}
                      </button>
                    )}
                    <span className="text-sm font-medium text-muted-foreground">Phrase {i + 1}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setPhrase(i, { removed: true })}
                    disabled={disabled}
                    aria-label={`Remove phrase ${i + 1}`}
                    title="Remove this phrase"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 />
                  </Button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={textId} className={FIELD_LABEL}>
                      They said
                    </label>
                    <Textarea
                      id={textId}
                      aria-label={`They said, phrase ${i + 1}`}
                      value={d.text}
                      onChange={(e) => setPhrase(i, { text: e.target.value })}
                      disabled={disabled}
                      aria-invalid={!d.text.trim() || undefined}
                      className="min-h-11 resize-none bg-background text-lg leading-snug md:text-lg"
                      {...heritageField}
                    />
                  </div>
                  <div>
                    <label htmlFor={englishId} className={FIELD_LABEL}>
                      In English
                    </label>
                    <Textarea
                      id={englishId}
                      aria-label={`In English, phrase ${i + 1}`}
                      value={d.translation}
                      onChange={(e) => setPhrase(i, { translation: e.target.value })}
                      disabled={disabled}
                      placeholder="No English yet"
                      className="min-h-11 resize-none bg-background text-base md:text-base"
                    />
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </section>

      {study.words.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-sans text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Key words
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              These become flashcards. Remove any that aren't worth learning.
            </p>
          </div>
          <ul className="space-y-2">
            {study.words.map((word, i) => {
              const d = draft.words[i]
              if (!d) return null
              const withPhrase = wordGoesWithPhrase(study, draft, i)
              const termId = `${uid}-w${i}-term`
              const meaningId = `${uid}-w${i}-meaning`

              if (d.removed || withPhrase) {
                return (
                  <li
                    key={`w${i}`}
                    className="flex min-h-11 items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-2"
                  >
                    <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                      <span className="line-through">{word.term}</span>{' '}
                      {withPhrase
                        ? `will be removed with phrase ${word.phrase + 1}`
                        : 'will be removed'}
                    </p>
                    {!withPhrase && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setWord(i, { removed: false })}
                        disabled={disabled}
                      >
                        <Undo2 /> Keep it
                      </Button>
                    )}
                  </li>
                )
              }

              return (
                <li key={`w${i}`} className="flex items-end gap-2">
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div>
                      <label htmlFor={termId} className={i === 0 ? FIELD_LABEL : 'sr-only'}>
                        Word
                      </label>
                      <Input
                        id={termId}
                        aria-label={`Word ${i + 1}`}
                        value={d.term}
                        onChange={(e) => setWord(i, { term: e.target.value })}
                        disabled={disabled}
                        aria-invalid={!d.term.trim() || undefined}
                        className="h-11 text-base font-semibold"
                        {...heritageField}
                      />
                    </div>
                    <div>
                      <label htmlFor={meaningId} className={i === 0 ? FIELD_LABEL : 'sr-only'}>
                        Meaning
                      </label>
                      <Input
                        id={meaningId}
                        aria-label={`Meaning of word ${i + 1}`}
                        value={d.meaning}
                        onChange={(e) => setWord(i, { meaning: e.target.value })}
                        disabled={disabled}
                        aria-invalid={!d.meaning.trim() || undefined}
                        className="h-11 text-base"
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setWord(i, { removed: true })}
                    disabled={disabled}
                    aria-label={`Remove key word ${word.term}`}
                    title="Remove this key word"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 />
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
