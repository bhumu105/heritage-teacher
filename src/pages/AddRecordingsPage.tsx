import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FolderUp,
  Loader2,
  Play,
  RotateCcw,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react'
import { ConsentClipPrompt } from '@/components/ConsentClipPrompt'
import { Stepper } from '@/components/Stepper'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import type { RecordingResult } from '@/hooks/useRecording'
import { useTeacher } from '@/hooks/useTeacher'
import { claimAudio, onAudioClaim } from '@/lib/audioBus'
import {
  ACCEPTED_SUMMARY,
  FILE_INPUT_ACCEPT,
  MAX_FILES_AT_ONCE,
  MAX_UPLOAD_BYTES,
  fileKey,
  formatBytes,
} from '@/lib/audioFile'
import { formatSeconds } from '@/lib/format'
import { languageLabel } from '@/lib/languages'
import { inspectAudioFile, type PickedAudio } from '@/lib/pickedAudio'
import {
  PIPELINE_STEPS,
  attachConsentClip,
  createRecordingSession,
  processLessonAudio,
  uploadToRecordings,
  type PipelineStep,
} from '@/lib/recording'
import { supabase } from '@/lib/supabase'
import type { UUID } from '@/lib/types'
import { cn } from '@/lib/utils'

type Phase = 'choose' | 'consent' | 'working' | 'finished'
type ItemStatus = 'waiting' | PipelineStep | 'done' | 'failed'

interface Item {
  key: string
  audio: PickedAudio
  status: ItemStatus
  /** Kept after a failure so "Try again" reuses the same session. */
  sessionId: UUID | null
  lessonId: UUID | null
  message: string | null
}

const STEPS = ['Choose', 'Permission', 'Saved'] as const

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function statusLabel(item: Item): string {
  if (item.status === 'waiting') return 'Waiting'
  if (item.status === 'done') return item.message ?? 'Added'
  if (item.status === 'failed') return item.message ?? 'Could not be added.'
  return `${PIPELINE_STEPS.find((s) => s.key === item.status)?.label ?? 'Working'}…`
}

/** Plays one local file at a time, so people can check what they picked. */
function usePreview() {
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const [unplayable, setUnplayable] = useState<string[]>([])
  const [self] = useState(() => ({}))
  const elRef = useRef<HTMLAudioElement | null>(null)

  const stop = useCallback(() => {
    elRef.current?.pause()
    setPlayingKey(null)
  }, [])

  useEffect(() => onAudioClaim(self, stop), [self, stop])
  useEffect(() => () => elRef.current?.pause(), [])

  const toggle = useCallback(
    (key: string, url: string) => {
      if (playingKey === key) {
        stop()
        return
      }
      claimAudio(self)
      elRef.current?.pause()
      const el = new Audio(url)
      el.onended = () => setPlayingKey(null)
      elRef.current = el
      setPlayingKey(key)
      el.play().catch(() => {
        setPlayingKey(null)
        setUnplayable((prev) => (prev.includes(key) ? prev : [...prev, key]))
      })
    },
    [playingKey, self, stop]
  )

  return { playingKey, unplayable, toggle, stop }
}

/**
 * Add voice notes and other sound files the family already has. Each file
 * becomes its own lesson, exactly as it sounds. The teacher still says yes out
 * loud first, live or in a voice note, and that clip is kept with every lesson
 * made here.
 */
export function AddRecordingsPage() {
  const { familyId } = useAuth()
  const { loading, teacher, has: hasConsent, error: teacherError } = useTeacher(familyId)

  const [phase, setPhase] = useState<Phase>('choose')
  const [items, setItems] = useState<Item[]>([])
  const [rejected, setRejected] = useState<{ name: string; reason: string }[]>([])
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const consentRef = useRef<RecordingResult | null>(null)
  const itemsRef = useRef<Item[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const preview = usePreview()

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  // Free the local preview URLs when leaving.
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.audio.url)), [])

  // Closing the tab mid-way would leave recordings half added.
  useEffect(() => {
    if (phase !== 'working') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [phase])

  function update(key: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  }

  async function addFiles(list: FileList | File[] | null | undefined) {
    const files = Array.from(list ?? [])
    if (files.length === 0 || reading) return
    setReading(true)
    const have = new Set(itemsRef.current.map((i) => i.key))
    const room = MAX_FILES_AT_ONCE - itemsRef.current.length
    const added: Item[] = []
    const refused: { name: string; reason: string }[] = []
    for (const file of files) {
      const key = fileKey(file)
      if (have.has(key)) continue // picked twice: once is enough
      if (added.length >= room) {
        refused.push({
          name: file.name,
          reason: `Only ${MAX_FILES_AT_ONCE} recordings can be added at a time. Add this one afterwards.`,
        })
        continue
      }
      const result = await inspectAudioFile(file)
      if (!result.ok) {
        refused.push({ name: file.name, reason: result.reason })
        continue
      }
      have.add(key)
      added.push({
        key,
        audio: result.audio,
        status: 'waiting',
        sessionId: null,
        lessonId: null,
        message: null,
      })
    }
    setItems((prev) => [...prev, ...added])
    setRejected(refused)
    setReading(false)
  }

  function removeItem(item: Item) {
    if (preview.playingKey === item.key) preview.stop()
    URL.revokeObjectURL(item.audio.url)
    setItems((prev) => prev.filter((i) => i.key !== item.key))
  }

  /** Turns one file into a lesson. Reports its own outcome on the item. */
  async function addOne(item: Item, consent: RecordingResult, userId: UUID) {
    if (!familyId || !teacher) return
    const fail = (message: string) => update(item.key, { status: 'failed', message })
    update(item.key, { status: 'uploading', message: null })

    let sessionId = item.sessionId
    if (!sessionId) {
      const { session, error } = await createRecordingSession(familyId, teacher.id, userId)
      if (error || !session) return fail(`Could not start: ${error ?? 'unknown error'}`)
      sessionId = session.id
      update(item.key, { sessionId })
    }

    // The spoken yes is stored with every lesson it covers.
    const clip = await uploadToRecordings(
      familyId,
      sessionId,
      'consent',
      consent.extension,
      consent.blob
    )
    const clipErr = clip.error ?? (await attachConsentClip(sessionId, clip.path))
    if (clipErr) return fail(`Saving the spoken permission failed: ${clipErr}`)

    const out = await processLessonAudio(
      {
        familyId,
        sessionId,
        blob: item.audio.blob,
        extension: item.audio.extension,
        durationSeconds: item.audio.durationSeconds,
      },
      (step) => update(item.key, { status: step })
    )
    if (out.error || !out.lessonId) return fail(out.error ?? 'The lesson could not be saved.')
    update(item.key, {
      status: 'done',
      lessonId: out.lessonId,
      message: out.translationError
        ? 'Added, but translating it failed.'
        : out.studySkipped
          ? 'Added. Practice phrases can be made from the lesson page.'
          : null,
    })
  }

  async function run(batch: Item[]) {
    const consent = consentRef.current
    if (!consent || batch.length === 0) return
    preview.stop()
    setPhase('working')
    const { data } = await supabase.auth.getUser()
    if (!data.user) {
      batch.forEach((i) =>
        update(i.key, { status: 'failed', message: 'Your session expired. Sign in again.' })
      )
      setPhase('finished')
      return
    }
    for (const item of batch) {
      await addOne(item, consent, data.user.id)
    }
    setPhase('finished')
  }

  function onConsent(result: RecordingResult) {
    consentRef.current = result
    void run(itemsRef.current.filter((i) => i.status === 'waiting'))
  }

  function startOver() {
    itemsRef.current.forEach((i) => URL.revokeObjectURL(i.audio.url))
    consentRef.current = null
    setItems([])
    setRejected([])
    setPhase('choose')
  }

  // ----- Render -----
  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading…
      </div>
    )
  }

  if (teacherError || !teacher) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>Something went wrong</CardTitle>
            <CardDescription className="text-base">
              {teacherError ?? 'No teacher profile found. Complete onboarding first.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="lg">
              <Link to="/library">Back to lessons</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const teacherName = teacher.display_name
  const langName = languageLabel(teacher.native_language)

  if (!hasConsent('record')) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>One thing first</CardTitle>
            <CardDescription className="text-base">
              Nothing of {teacherName} is added without their agreement. There is no consent on
              file right now, so start with the signed form on the Record page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg">
              <Link to="/record">
                Go to the consent step <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const count = items.length
  const doneCount = items.filter((i) => i.status === 'done').length
  const failedCount = items.filter((i) => i.status === 'failed').length
  const stepNow = phase === 'choose' ? 0 : phase === 'consent' ? 1 : 2

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {phase === 'choose' && (
        <Button asChild variant="ghost" className="-ml-3">
          <Link to="/record">
            <ArrowLeft /> Record now instead
          </Link>
        </Button>
      )}

      <header>
        <h1 className="text-3xl font-semibold">Add recordings you have</h1>
        <p className="mt-1 text-muted-foreground">
          {teacherName} · {langName}
        </p>
      </header>

      <Stepper
        steps={STEPS}
        current={stepNow}
        allDone={phase === 'finished' && failedCount === 0}
      />

      {phase === 'choose' && (
        <Card>
          <CardHeader>
            <CardTitle>Choose the recordings</CardTitle>
            <CardDescription className="text-base">
              Voice notes, voice memos or other sound files of {teacherName} speaking {langName}.
              Each one becomes its own lesson, kept exactly as it sounds.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={FILE_INPUT_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void addFiles(e.dataTransfer.files)
              }}
              disabled={reading}
              className={cn(
                'flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors',
                dragging ? 'border-accent bg-accent/10' : 'border-border hover:border-accent/60 hover:bg-muted/50'
              )}
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-accent/15 text-accent">
                {reading ? <Loader2 className="h-6 w-6 animate-spin" /> : <FolderUp className="h-6 w-6" />}
              </span>
              <span className="font-heading text-lg font-semibold">
                {reading ? 'Checking…' : count > 0 ? 'Choose more files' : 'Choose files'}
              </span>
              <span className="text-sm text-muted-foreground">
                {ACCEPTED_SUMMARY}. Up to {formatBytes(MAX_UPLOAD_BYTES)} each,{' '}
                {MAX_FILES_AT_ONCE} at a time.
              </span>
            </button>

            {rejected.length > 0 && (
              <div className="space-y-2 rounded-2xl border border-accent/40 bg-accent/10 p-4" role="alert">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <TriangleAlert className="h-4 w-4 shrink-0 text-accent" />
                  {rejected.length === 1 ? "One file wasn't added" : `${rejected.length} files weren't added`}
                </p>
                <ul className="space-y-1.5 text-sm">
                  {rejected.map((r, i) => (
                    <li key={`${r.name}-${i}`}>
                      <span className="font-medium break-all">{r.name}</span>
                      <span className="text-muted-foreground"> · {r.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {count > 0 && (
              <ul className="space-y-2" aria-label="Recordings to add">
                {items.map((item) => {
                  const playing = preview.playingKey === item.key
                  const noPreview = preview.unplayable.includes(item.key)
                  return (
                    <li
                      key={item.key}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
                    >
                      <button
                        type="button"
                        onClick={() => preview.toggle(item.key, item.audio.url)}
                        disabled={noPreview}
                        aria-label={`${playing ? 'Stop' : 'Play'} ${item.audio.name}`}
                        className={cn(
                          'flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40',
                          playing ? 'bg-accent text-accent-foreground' : 'bg-muted hover:bg-accent/15'
                        )}
                      >
                        {playing ? <Square className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{item.audio.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {item.audio.durationSeconds != null
                            ? formatSeconds(item.audio.durationSeconds)
                            : 'Length unknown'}{' '}
                          · {formatBytes(item.audio.size)}
                          {noPreview && " · Can't be played in this browser"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeItem(item)}
                        aria-label={`Remove ${item.audio.name}`}
                        className="shrink-0 text-muted-foreground"
                      >
                        <X />
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}

            <Button
              size="lg"
              className="w-full"
              disabled={count === 0 || reading}
              onClick={() => {
                preview.stop()
                setRejected([])
                setPhase('consent')
              }}
            >
              {count === 0 ? 'Continue' : `Continue with ${plural(count, 'recording', 'recordings')}`}
              <ArrowRight />
            </Button>
          </CardContent>
        </Card>
      )}

      {phase === 'consent' && (
        <>
          <ConsentClipPrompt
            teacherName={teacherName}
            languageName={langName}
            onCaptured={onConsent}
            agreement="that these recordings of my voice can be added to my family's lessons"
            description={`Before ${count === 1 ? 'this recording is' : `these ${count} recordings are`} added, ${teacherName} agrees out loud. Tap the button, have them read this line, then tap again. One yes covers ${count === 1 ? 'it' : 'all of them'}, and the clip is kept with ${count === 1 ? 'the lesson' : 'each lesson'}.`}
            allowVoiceNote
          />
          <Button variant="ghost" className="-ml-3" onClick={() => setPhase('choose')}>
            <ArrowLeft /> Change the recordings
          </Button>
        </>
      )}

      {(phase === 'working' || phase === 'finished') && (
        <Card>
          <CardHeader>
            <CardTitle role="status">
              {phase === 'working'
                ? `Adding ${plural(count, 'recording', 'recordings')}…`
                : failedCount === 0
                  ? `${plural(doneCount, 'lesson', 'lessons')} added`
                  : `${doneCount} of ${count} added`}
            </CardTitle>
            <CardDescription className="text-base">
              {phase === 'working'
                ? 'Keep this page open until it finishes.'
                : failedCount === 0
                  ? 'The words and the English were written by AI, so open each lesson and fix anything it got wrong.'
                  : `${plural(failedCount, 'recording', 'recordings')} could not be added. You can try again below.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ul className="space-y-2">
              {items.map((item) => {
                const active = item.status !== 'waiting' && item.status !== 'done' && item.status !== 'failed'
                return (
                  <li
                    key={item.key}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
                  >
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border',
                        item.status === 'done' && 'border-green-600 bg-green-600 text-white',
                        item.status === 'failed' && 'border-accent text-accent',
                        active && 'border-accent text-accent',
                        item.status === 'waiting' && 'border-border text-muted-foreground'
                      )}
                      aria-hidden
                    >
                      {item.status === 'done' ? (
                        <Check className="h-4 w-4" />
                      ) : item.status === 'failed' ? (
                        <TriangleAlert className="h-4 w-4" />
                      ) : active ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.audio.name}</p>
                      <p
                        className={cn(
                          'text-sm',
                          item.status === 'failed' ? 'text-foreground' : 'text-muted-foreground'
                        )}
                      >
                        {statusLabel(item)}
                      </p>
                    </div>
                    {item.status === 'done' && item.lessonId && (
                      <Button asChild variant="outline" className="shrink-0">
                        <Link to={`/lessons/${item.lessonId}`}>Open</Link>
                      </Button>
                    )}
                    {item.status === 'failed' && phase === 'finished' && (
                      <Button variant="outline" className="shrink-0" onClick={() => void run([item])}>
                        <RotateCcw /> Try again
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>

            {phase === 'finished' && (
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="flex-1">
                  <Link to="/library">
                    See your lessons <ArrowRight />
                  </Link>
                </Button>
                <Button onClick={startOver} size="lg" variant="outline" className="flex-1">
                  <FolderUp /> Add more
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
