import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  Mic,
  PartyPopper,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react'
import { LevelMeter } from '@/components/LevelMeter'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { useClipPlayer, useLessonAudio } from '@/hooks/useLessonAudio'
import { usePersistentState } from '@/hooks/usePersistentState'
import { useRecording } from '@/hooks/useRecording'
import { useTeacher } from '@/hooks/useTeacher'
import { lessonTitle } from '@/lib/format'
import { fetchLessonWithSession } from '@/lib/lessons'
import { buildStudy } from '@/lib/buildStudy'
import { lessonStudy } from '@/lib/study'
import type { Lesson, LessonStudy, RecordingSession } from '@/lib/types'
import { cn } from '@/lib/utils'

const SPEEDS = [
  { rate: 0.6, label: 'Slow' },
  { rate: 0.8, label: '0.8×' },
  { rate: 1, label: 'Normal' },
] as const

type Load =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; lesson: Lesson; session: RecordingSession | null }

export function PracticeLessonPage() {
  const { id } = useParams<{ id: string }>()
  const { familyId } = useAuth()
  const { teacher } = useTeacher(familyId)
  const teacherName = teacher?.display_name ?? 'Teacher'

  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!id) return
    fetchLessonWithSession(id).then(({ lesson, session, error }) => {
      if (!active) return
      if (error) setLoad({ status: 'error', message: error })
      else if (!lesson) setLoad({ status: 'missing' })
      else setLoad({ status: 'ready', lesson, session })
    })
    return () => {
      active = false
    }
  }, [id])

  const lesson = load.status === 'ready' ? load.lesson : null
  const session = load.status === 'ready' ? load.session : null
  const study = lesson ? lessonStudy(lesson) : null
  const { url: audioUrl, loading: audioLoading } = useLessonAudio(session?.raw_audio_uri ?? null)

  async function prepare() {
    if (!lesson) return
    setPreparing(true)
    setPrepareError(null)
    const { study: built, error } = await buildStudy(lesson.id)
    setPreparing(false)
    if (error || !built) {
      setPrepareError(error ?? 'Could not prepare practice.')
      return
    }
    setLoad({ status: 'ready', lesson: { ...lesson, study: built }, session })
  }

  if (load.status === 'loading') {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading…
      </div>
    )
  }

  if (load.status !== 'ready' || !lesson) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <p className="font-heading text-2xl font-semibold">
          {load.status === 'missing' ? 'Lesson not found' : 'Something went wrong'}
        </p>
        {load.status === 'error' && <p className="text-muted-foreground">{load.message}</p>}
        <Button asChild variant="outline">
          <Link to="/library">Back to lessons</Link>
        </Button>
      </div>
    )
  }

  if (!study) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <BackLink lesson={lesson} />
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
          <p className="font-heading text-2xl font-semibold">Let's get this lesson ready</p>
          <p className="text-muted-foreground">
            We'll split “{lessonTitle(lesson)}” into short phrases with English
            meanings, so you can practise them one at a time.
          </p>
          {prepareError && <p className="text-sm text-red-600">{prepareError}</p>}
          <Button size="lg" onClick={prepare} disabled={preparing || !lesson.transcript.trim()}>
            {preparing ? (
              <>
                <Loader2 className="animate-spin" /> Preparing…
              </>
            ) : (
              'Prepare practice'
            )}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <PhrasePractice
      key={lesson.id}
      lesson={lesson}
      study={study}
      audioUrl={audioUrl}
      audioLoading={audioLoading}
      hasAudio={session?.raw_audio_uri != null}
      teacherName={teacherName}
    />
  )
}

function BackLink({ lesson }: { lesson: Lesson }) {
  return (
    <Button asChild variant="ghost" className="-ml-3">
      <Link to={`/lessons/${lesson.id}`}>
        <ArrowLeft /> {lessonTitle(lesson)}
      </Link>
    </Button>
  )
}

interface PracticeProps {
  lesson: Lesson
  study: LessonStudy
  audioUrl: string | null
  audioLoading: boolean
  hasAudio: boolean
  teacherName: string
}

function PhrasePractice({ lesson, study, audioUrl, audioLoading, hasAudio, teacherName }: PracticeProps) {
  const total = study.phrases.length
  const [index, setIndex] = useState(0)
  const [finished, setFinished] = useState(false)
  const [showText, setShowText] = usePersistentState('practice.showText', true)
  const [showEnglish, setShowEnglish] = usePersistentState('practice.showEnglish', false)
  const [rate, setRate] = usePersistentState<number>('practice.rate', 1)
  const [loop, setLoop] = useState(false)
  const [revealed, setRevealed] = useState({ text: false, english: false })

  const { play, stop, playingId } = useClipPlayer(audioUrl)
  const recorder = useRecording()
  const [myTake, setMyTake] = useState<string | null>(null)
  const [playingMine, setPlayingMine] = useState(false)
  const mineRef = useRef<HTMLAudioElement | null>(null)

  const phrase = study.phrases[index]
  const words = study.words.filter((w) => w.phrase === index)
  const teacherPlaying = playingId === 'teacher'
  const textVisible = showText || revealed.text
  const englishVisible = showEnglish || revealed.english

  const stopMine = useCallback(() => {
    mineRef.current?.pause()
    mineRef.current = null
    setPlayingMine(false)
  }, [])

  // Moving to another phrase: stop all audio and forget the last attempt.
  const showPhrase = useCallback(
    (next: number) => {
      stop()
      stopMine()
      setRevealed({ text: false, english: false })
      setMyTake((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
      setIndex(next)
    },
    [stop, stopMine]
  )

  useEffect(() => {
    return () => {
      recorder.reset()
      mineRef.current?.pause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount only
  }, [])

  const listen = useCallback(() => {
    if (teacherPlaying) {
      stop()
      return
    }
    stopMine()
    void play({ id: 'teacher', start: phrase.start, end: phrase.end, rate, loop })
  }, [teacherPlaying, stop, stopMine, play, phrase, rate, loop])

  function playMine(): Promise<void> {
    return new Promise((resolve) => {
      if (!myTake) return resolve()
      stopMine()
      const el = new Audio(myTake)
      mineRef.current = el
      setPlayingMine(true)
      const done = () => {
        if (mineRef.current === el) {
          mineRef.current = null
          setPlayingMine(false)
        }
        resolve()
      }
      el.onended = done
      el.onpause = done
      el.play().catch(done)
    })
  }

  async function compare() {
    stop()
    stopMine()
    if (audioUrl) await play({ id: 'teacher', start: phrase.start, end: phrase.end, rate })
    await new Promise((r) => setTimeout(r, 350))
    await playMine()
  }

  async function toggleRecording() {
    if (recorder.state === 'recording') {
      const result = await recorder.stop()
      setMyTake((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(result.blob)
      })
      return
    }
    stop()
    stopMine()
    await recorder.start()
  }

  const go = useCallback(
    (delta: number) => {
      const next = index + delta
      if (next < 0) return
      if (next >= total) {
        stop()
        stopMine()
        setFinished(true)
        return
      }
      showPhrase(next)
    },
    [index, total, stop, stopMine, showPhrase]
  )

  // Desktop shortcuts: Space = listen, ←/→ = previous/next.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (finished) return
      if (e.key === ' ' && audioUrl) {
        e.preventDefault()
        listen()
      } else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [listen, go, finished, audioUrl])

  if (finished) {
    return (
      <div className="mx-auto max-w-xl space-y-6 py-6 text-center">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-accent/15 text-accent">
          <PartyPopper className="h-10 w-10" />
        </span>
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold">Lovely work!</h1>
          <p className="text-lg text-muted-foreground">
            You went through all {total} {total === 1 ? 'phrase' : 'phrases'} of “
            {lessonTitle(lesson)}”. They're now in your flashcards for review.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button asChild size="lg">
            <Link to="/practice">Review flashcards</Link>
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => {
              setFinished(false)
              showPhrase(0)
            }}
          >
            <RotateCcw /> Practise again
          </Button>
        </div>
        <Button asChild variant="link">
          <Link to={`/lessons/${lesson.id}`}>Back to the lesson</Link>
        </Button>
      </div>
    )
  }

  const recording = recorder.state === 'recording'

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <BackLink lesson={lesson} />
        <span className="shrink-0 text-sm font-medium text-muted-foreground">
          {index + 1} / {total}
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${((index + 1) / total) * 100}%` }}
        />
      </div>

      {/* The phrase */}
      <section className="space-y-4 rounded-3xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        {textVisible ? (
          <p className="font-heading text-3xl font-semibold leading-snug sm:text-4xl" lang={lesson.language_code}>
            {phrase.text}
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed((r) => ({ ...r, text: true }))}
            className="mx-auto block rounded-xl border border-dashed border-border px-5 py-4 text-muted-foreground hover:bg-muted"
          >
            Listen first, then tap to see the words
          </button>
        )}

        {englishVisible ? (
          <p className="text-lg italic text-muted-foreground">{phrase.translation}</p>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed((r) => ({ ...r, english: true }))}
            className="text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            What does it mean?
          </button>
        )}

        {words.length > 0 && textVisible && (
          <ul className="flex flex-wrap justify-center gap-2 pt-1">
            {words.map((w) => (
              <li key={w.term} className="rounded-full bg-muted px-3 py-1 text-sm">
                <span className="font-semibold">{w.term}</span>{' '}
                <span className="text-muted-foreground">{w.meaning}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Listen */}
      <section className="flex flex-col items-center gap-4">
        {hasAudio ? (
          <>
            <button
              type="button"
              onClick={listen}
              disabled={!audioUrl}
              className={cn(
                'flex h-20 w-20 items-center justify-center rounded-full shadow-lg transition active:scale-95 disabled:opacity-50',
                teacherPlaying ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground'
              )}
              aria-label={teacherPlaying ? 'Stop' : `Hear ${teacherName} say it`}
            >
              {audioLoading ? (
                <Loader2 className="h-8 w-8 animate-spin" />
              ) : teacherPlaying ? (
                <Square className="h-7 w-7 fill-current" />
              ) : (
                <Volume2 className="h-9 w-9" />
              )}
            </button>
            <p className="text-sm text-muted-foreground">
              {teacherPlaying ? `${teacherName} is speaking…` : `Hear ${teacherName} say it`}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex rounded-full border border-border bg-card p-1" role="group" aria-label="Speed">
                {SPEEDS.map((s) => (
                  <button
                    key={s.rate}
                    type="button"
                    onClick={() => setRate(s.rate)}
                    aria-pressed={rate === s.rate}
                    className={cn(
                      'rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                      rate === s.rate ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <ToggleChip on={loop} onClick={() => setLoop((v) => !v)} icon={<Repeat className="h-4 w-4" />}>
                Repeat
              </ToggleChip>
            </div>
          </>
        ) : (
          <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
            There's no recording attached to this lesson, so you can read and
            say the phrases, but not hear them.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <ToggleChip
            on={showText}
            onClick={() => setShowText((v) => !v)}
            icon={showText ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          >
            {showText ? 'Words shown' : 'Listen only'}
          </ToggleChip>
          <ToggleChip on={showEnglish} onClick={() => setShowEnglish((v) => !v)} icon={<Languages className="h-4 w-4" />}>
            {showEnglish ? 'English shown' : 'English hidden'}
          </ToggleChip>
        </div>
      </section>

      {/* Your turn */}
      <section className="space-y-4 rounded-3xl border border-border bg-muted/40 p-5 sm:p-6">
        <div className="text-center">
          <h2 className="text-xl font-semibold">Your turn</h2>
          <p className="text-sm text-muted-foreground">
            Say it out loud, then compare. Your recordings stay on this device
            and are never uploaded.
          </p>
        </div>

        {recording && <LevelMeter level={recorder.level} active />}
        {recorder.error && (
          <p className="text-center text-sm text-red-600">
            Couldn't use the microphone: {recorder.error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            size="lg"
            variant={recording ? 'destructive' : myTake ? 'outline' : 'default'}
            onClick={toggleRecording}
            className="rounded-full"
          >
            {recording ? (
              <>
                <Square className="fill-current" /> Stop
              </>
            ) : myTake ? (
              <>
                <RotateCcw /> Try again
              </>
            ) : (
              <>
                <Mic /> Say it yourself
              </>
            )}
          </Button>
          {myTake && !recording && (
            <>
              <Button size="lg" variant="outline" className="rounded-full" onClick={() => (playingMine ? stopMine() : playMine())}>
                {playingMine ? <Square className="fill-current" /> : <Play />} You
              </Button>
              {audioUrl && (
                <Button size="lg" className="rounded-full" onClick={compare}>
                  <Play /> {teacherName}, then you
                </Button>
              )}
            </>
          )}
        </div>
      </section>

      <nav className="flex items-center justify-between gap-3 pb-4">
        <Button size="lg" variant="ghost" onClick={() => go(-1)} disabled={index === 0}>
          <ChevronLeft /> Back
        </Button>
        <Button size="lg" onClick={() => go(1)}>
          {index === total - 1 ? 'Finish' : 'Next phrase'} <ChevronRight />
        </Button>
      </nav>
    </div>
  )
}

function ToggleChip({
  on,
  onClick,
  icon,
  children,
}: {
  on: boolean
  onClick: () => void
  icon: ReactNode
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
        on ? 'border-accent/40 bg-accent/10 text-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'
      )}
    >
      {icon}
      {children}
    </button>
  )
}
