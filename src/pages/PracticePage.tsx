import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  CloudOff,
  Ear,
  Flame,
  GraduationCap,
  Loader2,
  Play,
  Sparkles,
  Square,
} from 'lucide-react'
import { BottomBar, FocusBar } from '@/components/FocusChrome'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { loadLessonAudio, useClipPlayer, useLessonAudio } from '@/hooks/useLessonAudio'
import { useLessons } from '@/hooks/useLessons'
import { useReviewState, type SyncStatus } from '@/hooks/useReviewState'
import { usePersistentState } from '@/hooks/usePersistentState'
import { useTeacher } from '@/hooks/useTeacher'
import { lessonTitle } from '@/lib/format'
import { reviewMinutes } from '@/lib/guide'
import { fetchAudioPaths } from '@/lib/lessons'
import {
  buildCards,
  grade as gradeCard,
  intervalLabel,
  nextBox,
  pickSession,
  practisedToday,
  recentDays,
  streak as streakDays,
  summarize,
  type Grade,
  type ReviewCard,
  type ReviewState,
} from '@/lib/review'
import { buildStudy } from '@/lib/buildStudy'
import { lessonStudy } from '@/lib/study'
import type { Lesson, LessonStudy, UUID } from '@/lib/types'
import { cn } from '@/lib/utils'

type Mode = 'listen' | 'read'

export function PracticePage() {
  // /practice is the hub; /practice/review is a flashcard session in focus
  // mode (AppShell hides the navigation there). Being a real URL means the
  // browser's back button leaves the session, as people expect.
  const { mode: routeMode } = useParams<{ mode?: string }>()
  const inReview = routeMode === 'review'
  const navigate = useNavigate()
  const { user, familyId } = useAuth()
  const userId = user?.id ?? null
  const { lessons, loading } = useLessons(familyId)
  const { teacher } = useTeacher(familyId)
  const teacherName = teacher?.display_name ?? 'Teacher'

  // Studies prepared on this page, layered over the fetched lessons.
  const [prepared, setPrepared] = useState<Record<UUID, LessonStudy>>({})
  const allLessons = useMemo(
    () => lessons.map((l) => (prepared[l.id] ? { ...l, study: prepared[l.id] } : l)),
    [lessons, prepared]
  )

  const [audioPaths, setAudioPaths] = useState<Map<UUID, string>>(new Map())
  useEffect(() => {
    if (!familyId) return
    let active = true
    fetchAudioPaths(familyId).then((m) => active && setAudioPaths(m))
    return () => {
      active = false
    }
  }, [familyId, lessons.length])

  const { state, update, status: syncStatus } = useReviewState(userId)

  const [mode, setMode] = usePersistentState<Mode>('review.mode', 'listen')
  const [session, setSession] = useState<ReviewCard[] | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const cards = useMemo(() => buildCards(allLessons), [allLessons])
  const summary = summarize(cards, state, now)
  const todays = useMemo(() => pickSession(cards, state, now), [cards, state, now])
  const streak = streakDays(state.days, now)
  const doneToday = practisedToday(state.days, now)

  const ready = allLessons.filter((l) => lessonStudy(l))
  const notReady = allLessons.filter((l) => !lessonStudy(l) && l.transcript.trim())

  const onGrade = useCallback(
    (card: ReviewCard, g: Grade) => update((prev) => gradeCard(prev, card.id, g, Date.now())),
    [update]
  )

  // Coming back from a session, "what's due" must be judged against the
  // current time, not the time this page first opened.
  const refreshNow = useCallback(() => setNow(Date.now()), [])
  useEffect(() => {
    window.addEventListener('popstate', refreshNow)
    return () => window.removeEventListener('popstate', refreshNow)
  }, [refreshNow])

  function start(cardsToReview: ReviewCard[]) {
    setSession(cardsToReview)
    navigate('/practice/review')
  }

  function startExtra() {
    start([...cards].sort(() => Math.random() - 0.5).slice(0, 10))
  }

  // Keep the frozen session in step with the URL. (Adjusting state during
  // render is React's recommended alternative to an effect here.)
  if (!inReview && session) {
    // Left the session (finished, closed, or browser back).
    setSession(null)
  } else if (inReview && !session && !loading && todays.length > 0) {
    // Arrived straight at /practice/review, e.g. from the Library's
    // "Start review": begin today's session.
    setSession(todays)
  }

  if (inReview) {
    if (session) {
      return (
        <ReviewSession
          key={session.map((c) => c.id).join('|')}
          cards={session}
          mode={mode}
          audioPaths={audioPaths}
          teacherName={teacherName}
          progress={state.cards}
          onGrade={onGrade}
          onLeave={refreshNow}
          onExit={() => {
            refreshNow()
            navigate('/practice')
          }}
          streakAfter={doneToday ? streak : streak + 1}
        />
      )
    }
    if (loading) {
      return (
        <p className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Getting your cards…
        </p>
      )
    }
    // Nothing due: the hub explains that better than an empty session.
    return <Navigate to="/practice" replace />
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-semibold sm:text-4xl">Practice</h1>
        <p className="mt-1 text-muted-foreground">
          Little and often: five minutes a day with {teacherName}'s voice goes a long way.
        </p>
        <SyncNote status={syncStatus} />
      </header>

      {loading && cards.length === 0 ? (
        <p className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your cards…
        </p>
      ) : cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <GraduationCap className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-3 font-heading text-xl font-semibold">No flashcards yet</p>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            {notReady.length > 0
              ? 'Prepare your lessons below and their phrases and key words become flashcards.'
              : 'Record a lesson first. Its phrases and key words become flashcards here.'}
          </p>
          {notReady.length === 0 && (
            <Button asChild className="mt-4">
              <Link to="/record">Record a lesson</Link>
            </Button>
          )}
        </div>
      ) : (
        <section className="space-y-4 rounded-3xl bg-primary p-6 text-primary-foreground shadow-md sm:p-8">
          {todays.length > 0 ? (
            <>
              <div>
                <p className="font-heading text-2xl font-semibold">Today's review</p>
                <p className="opacity-85">
                  {todays.length} {todays.length === 1 ? 'card' : 'cards'} · about{' '}
                  {reviewMinutes(todays.length)} min
                </p>
              </div>
              <div className="flex rounded-full bg-primary-foreground/10 p-1 text-sm" role="group" aria-label="Card style">
                {(
                  [
                    { value: 'listen', label: 'Listen first', icon: Ear },
                    { value: 'read', label: 'Read first', icon: BookOpen },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMode(value)}
                    aria-pressed={mode === value}
                    className={cn(
                      'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3 font-medium transition-colors',
                      mode === value ? 'bg-primary-foreground text-primary' : 'opacity-80 hover:opacity-100'
                    )}
                  >
                    <Icon className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>
              <Button
                size="lg"
                onClick={() => start(todays)}
                className="h-14 w-full bg-accent text-lg text-accent-foreground hover:bg-accent/90"
              >
                Start review <ChevronRight />
              </Button>
            </>
          ) : (
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <Sparkles className="h-10 w-10 shrink-0 text-accent" />
              <div className="flex-1">
                <p className="font-heading text-2xl font-semibold">All caught up!</p>
                <p className="opacity-85">
                  {summary.fresh > 0
                    ? `Nothing is due right now. ${summary.fresh} new ${summary.fresh === 1 ? 'card is' : 'cards are'} waiting for tomorrow.`
                    : 'Nothing is due right now. Your next cards come back tomorrow.'}
                </p>
              </div>
              <Button onClick={startExtra} className="bg-primary-foreground text-primary hover:bg-primary-foreground/90">
                Practise a few extra
              </Button>
            </div>
          )}
        </section>
      )}

      {cards.length > 0 && (
        <WeekCard days={state.days} now={now} streak={streak} learned={summary.learned} total={summary.total} />
      )}

      {ready.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Practise a lesson</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {ready.map((l) => {
              const study = lessonStudy(l)!
              return (
                <Link
                  key={l.id}
                  to={`/lessons/${l.id}/practice`}
                  className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition hover:border-accent/60 hover:shadow-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-heading text-lg font-semibold">{lessonTitle(l)}</span>
                    <span className="block text-sm text-muted-foreground">
                      {study.phrases.length} {study.phrases.length === 1 ? 'phrase' : 'phrases'}
                      {study.words.length > 0 && ` · ${study.words.length} key words`}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {notReady.length > 0 && (
        <PrepareAll
          lessons={notReady}
          onPrepared={(id, study) => setPrepared((p) => ({ ...p, [id]: study }))}
        />
      )}
    </div>
  )
}

function SyncNote({ status }: { status: SyncStatus }) {
  const text =
    status === 'synced'
      ? 'Progress saved to your account, so it follows you to your other devices.'
      : status === 'offline'
        ? "Progress is saved on this device and will sync when you're back online."
        : 'Syncing your progress…'
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
      {status === 'synced' ? (
        <Cloud className="h-3.5 w-3.5" />
      ) : status === 'offline' ? (
        <CloudOff className="h-3.5 w-3.5" />
      ) : (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      )}
      {text}
    </p>
  )
}

/**
 * Streak and progress in one calm card: the last seven days as dots (so a
 * streak is something you can see growing), and how much has stuck.
 */
function WeekCard({
  days,
  now,
  streak,
  learned,
  total,
}: {
  days: string[]
  now: number
  streak: number
  learned: number
  total: number
}) {
  const week = recentDays(days, now)
  const pct = total > 0 ? Math.round((learned / total) * 100) : 0
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5" aria-label="Your progress">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2">
          <Flame className={cn('h-5 w-5 shrink-0', streak > 0 ? 'text-orange-500' : 'text-muted-foreground')} />
          <span>
            <strong className="font-heading text-xl font-semibold">
              {streak > 0 ? `${streak}-day streak` : 'No streak yet'}
            </strong>
            <span className="block text-sm text-muted-foreground">
              {streak > 0 ? 'Practise each day to keep it going.' : 'Review a few cards today to start one.'}
            </span>
          </span>
        </p>
        <ol className="flex justify-between gap-1.5 sm:gap-2" aria-label="Last seven days">
          {week.map((d) => (
            <li key={d.date} className="flex flex-col items-center gap-1.5">
              <span
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold',
                  d.practised
                    ? 'bg-accent text-accent-foreground'
                    : 'bg-muted text-muted-foreground',
                  d.today && 'ring-2 ring-accent ring-offset-2 ring-offset-card'
                )}
                aria-label={`${d.today ? 'Today' : d.date}: ${d.practised ? 'practised' : 'no practice'}`}
              >
                {d.practised ? <Check className="h-4 w-4" /> : d.label}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
          <span className="font-medium">Cards you know well</span>
          <span className="tabular-nums text-muted-foreground">
            {learned} of {total}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </section>
  )
}

function PrepareAll({
  lessons,
  onPrepared,
}: {
  lessons: Lesson[]
  onPrepared: (lessonId: UUID, study: LessonStudy) => void
}) {
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [failures, setFailures] = useState<string[]>([])

  async function run() {
    const queue = [...lessons]
    setRunning(true)
    setDone(0)
    setTotal(queue.length)
    setFailures([])
    for (const lesson of queue) {
      const { study, error } = await buildStudy(lesson.id)
      if (study) onPrepared(lesson.id, study)
      else setFailures((f) => [...f, `${lessonTitle(lesson)}: ${error}`])
      setDone((d) => d + 1)
    }
    setRunning(false)
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">
            {lessons.length} {lessons.length === 1 ? 'lesson isn’t' : 'lessons aren’t'} ready for practice yet
          </h2>
          <p className="text-sm text-muted-foreground">
            Preparing splits each one into phrases and key words. It takes a few
            seconds per lesson.
          </p>
        </div>
        <Button onClick={run} disabled={running}>
          {running ? (
            <>
              <Loader2 className="animate-spin" /> Preparing {Math.min(done + 1, total)} of {total}…
            </>
          ) : (
            `Prepare ${lessons.length === 1 ? 'it' : `all ${lessons.length}`}`
          )}
        </Button>
      </div>
      <ul className="flex flex-wrap gap-2 text-sm text-muted-foreground">
        {lessons.map((l) => (
          <li key={l.id} className="rounded-full bg-muted px-3 py-1">
            {lessonTitle(l)}
          </li>
        ))}
      </ul>
      {failures.length > 0 && (
        <ul className="space-y-1 text-sm text-red-600">
          {failures.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ----- Review session -----

interface SessionProps {
  cards: ReviewCard[]
  mode: Mode
  audioPaths: Map<UUID, string>
  teacherName: string
  /** Live scheduling state, for the "next review" hints. */
  progress: ReviewState['cards']
  onGrade: (card: ReviewCard, g: Grade) => void
  /** Called when the learner closes the session early (the X). */
  onLeave: () => void
  onExit: () => void
  streakAfter: number
}

const MAX_REPEATS = 2

function ReviewSession({ cards, mode, audioPaths, teacherName, progress, onGrade, onLeave, onExit, streakAfter }: SessionProps) {
  const [queue, setQueue] = useState(cards)
  const [position, setPosition] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [tally, setTally] = useState({ again: 0, good: 0, easy: 0 })
  const [repeats, setRepeats] = useState<Record<string, number>>({})

  const card = queue[position] as ReviewCard | undefined
  const path = card ? audioPaths.get(card.sessionId) ?? null : null
  const { url, loading: audioLoading } = useLessonAudio(path)
  const { play, stop, playingId } = useClipPlayer(url)
  const playing = playingId === 'card'

  const listenFirst = mode === 'listen' && card?.kind === 'phrase' && path != null
  const showFront = !listenFirst || revealed

  // Warm the next card's audio so it's instant.
  const nextPath = queue[position + 1] ? audioPaths.get(queue[position + 1].sessionId) : undefined
  useEffect(() => {
    if (nextPath) loadLessonAudio(nextPath).catch(() => {})
  }, [nextPath])

  const hear = useCallback(() => {
    if (!card) return
    if (playing) {
      stop()
      return
    }
    void play({ id: 'card', start: card.start, end: card.end })
  }, [card, playing, play, stop])

  // Listen-first cards speak as soon as their audio is ready (once per showing).
  const autoPlayedRef = useRef<number | null>(null)
  useEffect(() => {
    if (!card || !listenFirst || !url || autoPlayedRef.current === position) return
    autoPlayedRef.current = position
    void play({ id: 'card', start: card.start, end: card.end })
  }, [card, listenFirst, url, position, play])

  const answer = useCallback(
    (g: Grade) => {
      if (!card) return
      stop()
      onGrade(card, g)
      setTally((t) => ({ ...t, [g]: t[g] + 1 }))
      if (g === 'again' && (repeats[card.id] ?? 0) < MAX_REPEATS) {
        setRepeats((r) => ({ ...r, [card.id]: (r[card.id] ?? 0) + 1 }))
        setQueue((q) => [...q, card])
      }
      setRevealed(false)
      setPosition((p) => p + 1)
    },
    [card, onGrade, repeats, stop]
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!card) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (!revealed) setRevealed(true)
        else answer('good')
      } else if (revealed && e.key === '1') answer('again')
      else if (revealed && e.key === '2') answer('good')
      else if (revealed && e.key === '3') answer('easy')
      else if (e.key.toLowerCase() === 'p') hear()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, revealed, answer, hear])

  if (!card) {
    const reviewed = tally.again + tally.good + tally.easy
    return (
      <div className="mx-auto max-w-xl animate-in fade-in zoom-in-95 space-y-6 py-12 text-center duration-300">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-orange-500/15">
          <Flame className="h-10 w-10 text-orange-500" />
        </span>
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold">Done for today!</h1>
          <p className="text-lg text-muted-foreground">
            {reviewed} {reviewed === 1 ? 'card' : 'cards'} reviewed ·{' '}
            {streakAfter} {streakAfter === 1 ? 'day' : 'days'} in a row
          </p>
        </div>
        <div className="mx-auto grid max-w-sm grid-cols-3 gap-2 text-sm">
          <div className="rounded-2xl bg-muted p-3">
            <p className="text-xl font-semibold">{tally.easy}</p>
            <p className="text-muted-foreground">easy</p>
          </div>
          <div className="rounded-2xl bg-muted p-3">
            <p className="text-xl font-semibold">{tally.good}</p>
            <p className="text-muted-foreground">got it</p>
          </div>
          <div className="rounded-2xl bg-muted p-3">
            <p className="text-xl font-semibold">{tally.again}</p>
            <p className="text-muted-foreground">again</p>
          </div>
        </div>
        <Button size="lg" onClick={onExit}>
          Back to practice
        </Button>
      </div>
    )
  }

  const goodBox = nextBox(progress[card.id]?.box ?? null, 'good')
  const easyBox = nextBox(progress[card.id]?.box ?? null, 'easy')

  return (
    <div className="space-y-6 pb-32">
      <FocusBar
        closeTo="/practice"
        closeLabel="End review"
        onClose={onLeave}
        current={position + 1}
        total={queue.length}
      />

      {/* Keyed so each new card slides in. */}
      <section
        key={position}
        className="flex min-h-[min(62svh,34rem)] animate-in fade-in slide-in-from-right-4 flex-col items-center justify-center gap-5 rounded-3xl border border-border bg-card p-6 text-center shadow-sm duration-300 sm:p-10"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {card.kind === 'word' ? 'Key word' : 'Phrase'} · {card.lessonTitle}
        </p>

        {showFront ? (
          <p className="font-heading text-3xl font-semibold leading-snug sm:text-4xl">{card.front}</p>
        ) : (
          <p className="text-lg text-muted-foreground">Listen. What did {teacherName} say?</p>
        )}

        {path && (
          <button
            type="button"
            onClick={hear}
            disabled={!url}
            className={cn(
              'flex min-h-12 items-center gap-2 rounded-full px-5 font-medium transition active:scale-95 disabled:opacity-50',
              playing ? 'bg-primary text-primary-foreground' : 'bg-accent/15 text-foreground hover:bg-accent/25'
            )}
          >
            {audioLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : playing ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-5 w-5" />
            )}
            {card.kind === 'word' ? 'Hear it in a sentence' : `Hear ${teacherName}`}
          </button>
        )}

        {revealed && (
          <div className="w-full animate-in fade-in slide-in-from-bottom-2 space-y-2 border-t border-border pt-5 duration-200">
            <p className="text-xl">{card.back}</p>
            {card.context && (
              <p className="text-sm text-muted-foreground">
                In: <span className="italic">{card.context}</span>
              </p>
            )}
          </div>
        )}
      </section>

      <BottomBar>
        {revealed ? (
          <div className="space-y-2">
            <p className="text-center text-sm text-muted-foreground">How well did you know it?</p>
            <div className="grid grid-cols-3 gap-2">
              <GradeButton onClick={() => answer('again')} label="Again" hint="soon" tone="again" />
              <GradeButton onClick={() => answer('good')} label="Got it" hint={intervalLabel(goodBox)} tone="good" />
              <GradeButton onClick={() => answer('easy')} label="Easy" hint={intervalLabel(easyBox)} tone="easy" />
            </div>
          </div>
        ) : (
          <Button size="lg" className="h-14 w-full text-lg" onClick={() => setRevealed(true)}>
            Show answer
          </Button>
        )}
      </BottomBar>
    </div>
  )
}

function GradeButton({
  onClick,
  label,
  hint,
  tone,
}: {
  onClick: () => void
  label: string
  hint: string
  tone: 'again' | 'good' | 'easy'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        // One palette, three weights: the usual answer ("Got it") is the solid
        // one, "Again" is quiet, "Easy" is tinted. No off-brand red/green/blue.
        'flex h-16 flex-col items-center justify-center rounded-2xl border font-semibold transition active:scale-95',
        tone === 'again' && 'border-border bg-card text-foreground hover:bg-muted',
        tone === 'good' && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
        tone === 'easy' && 'border-accent/40 bg-accent/10 text-foreground hover:bg-accent/20'
      )}
    >
      {label}
      <span className="text-xs font-normal opacity-80">{hint}</span>
    </button>
  )
}
