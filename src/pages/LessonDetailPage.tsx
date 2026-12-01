import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ArrowLeft, ChevronRight, GraduationCap, Loader2, Pencil, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { AudioPlayer } from '@/components/AudioPlayer'
import { DeleteConfirm } from '@/components/DeleteConfirm'
import { PhraseList } from '@/components/PhraseList'
import { useAuth } from '@/hooks/useAuth'
import { useLessonAudio } from '@/hooks/useLessonAudio'
import { useTeacher } from '@/hooks/useTeacher'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { lessonTitle } from '@/lib/format'
import { languageLabel } from '@/lib/languages'
import {
  ensureCulturalNote,
  fetchLessonWithSession,
  updateLesson,
} from '@/lib/lessons'
import { buildStudy } from '@/lib/buildStudy'
import { eraseLesson } from '@/lib/consents'
import { lessonStudy } from '@/lib/study'
import type { Lesson, RecordingSession } from '@/lib/types'

type Status = 'loading' | 'ready' | 'not-found' | 'error'

export function LessonDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { familyId } = useAuth()
  const { teacher } = useTeacher(familyId)

  // The fetched lesson, tagged with the id it was fetched for, so a stale
  // result never shows while a newly opened lesson is still loading.
  const [loaded, setLoaded] = useState<{
    id: string
    lesson: Lesson | null
    session: RecordingSession | null
    error: string | null
  } | null>(null)
  const current = id && loaded?.id === id ? loaded : null
  const lesson = current?.lesson ?? null
  const session = current?.session ?? null
  const errorMsg = current?.error ?? null
  const status: Status = !id
    ? 'not-found'
    : !current
      ? 'loading'
      : current.error
        ? 'error'
        : !current.lesson
          ? 'not-found'
          : 'ready'
  const setLesson = (next: Lesson) =>
    setLoaded((prev) => (prev ? { ...prev, lesson: next } : prev))

  const [editing, setEditing] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [transcriptDraft, setTranscriptDraft] = useState('')
  const [translationDraft, setTranslationDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<string | null>(null)
  const [fetchingNote, setFetchingNote] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)

  const study = lesson ? lessonStudy(lesson) : null
  const { url: audioUrl } = useLessonAudio(session?.raw_audio_uri ?? null)

  // Load (or reload, when the route id changes).
  useEffect(() => {
    if (!id) return
    let active = true
    fetchLessonWithSession(id).then((result) => {
      if (active) setLoaded({ id, ...result })
    })
    return () => {
      active = false
    }
  }, [id])

  const dirty =
    lesson != null &&
    (titleDraft.trim() !== (lesson.title ?? '') ||
      transcriptDraft !== lesson.transcript ||
      translationDraft !== (lesson.translation ?? ''))

  function startEditing() {
    if (!lesson) return
    setTitleDraft(lesson.title ?? '')
    setTranscriptDraft(lesson.transcript)
    setTranslationDraft(lesson.translation ?? '')
    setSaveMsg(null)
    setEditing(true)
  }

  async function saveEdits() {
    if (!lesson) return
    if (!dirty) {
      setEditing(false)
      return
    }
    setSaving(true)
    setSaveMsg(null)
    const transcriptChanged = transcriptDraft !== lesson.transcript
    const patch = {
      title: titleDraft.trim() || null,
      transcript: transcriptDraft,
      translation: translationDraft || null,
      // Phrases were built from the old wording; clear them so practice gets
      // rebuilt from the corrected transcript. (Only touch the column when it
      // has data, so this also works before migration 0005 is applied.)
      ...(transcriptChanged && lesson.study ? { study: null } : {}),
    }
    const err = await updateLesson(lesson.id, patch)
    if (err) {
      setSaveMsg(`Save failed: ${err}`)
      setSaving(false)
      return
    }
    setLesson({ ...lesson, ...patch })
    setSaving(false)
    setEditing(false)
  }

  async function generateNote() {
    if (!lesson) return
    setFetchingNote(true)
    setNoteError(null)
    const { culturalNote, error } = await ensureCulturalNote(lesson.id)
    setFetchingNote(false)
    if (error) {
      setNoteError(`Could not write a note: ${error}`)
      return
    }
    setLesson({ ...lesson, cultural_note: culturalNote })
  }

  async function prepareStudy(rebuild = false) {
    if (!lesson) return
    setPreparing(true)
    setPrepareError(null)
    const { study: built, error } = await buildStudy(lesson.id, rebuild)
    setPreparing(false)
    if (error || !built) {
      setPrepareError(error ?? 'Could not prepare practice.')
      return
    }
    setLesson({ ...lesson, study: built })
  }

  async function handleDelete(): Promise<string | null> {
    if (!lesson) return 'No lesson'
    const err = await eraseLesson(lesson.id)
    if (err) return err
    navigate('/library', { replace: true })
    return null
  }

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading…
      </div>
    )
  }

  if (status === 'not-found' || status === 'error' || !lesson) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>
              {status === 'not-found' ? 'Lesson not found' : 'Something went wrong'}
            </CardTitle>
            <CardDescription className="text-base">
              {status === 'not-found'
                ? 'It may have been deleted, or you might not have access.'
                : errorMsg ?? 'Unknown error'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-3">
            {status === 'error' && <Button onClick={() => navigate(0)}>Try again</Button>}
            <Button asChild variant="outline">
              <Link to="/library">Back to lessons</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="ghost" className="-ml-3">
          <Link to="/library">
            <ArrowLeft /> All lessons
          </Link>
        </Button>
        {!editing && (
          <Button variant="outline" onClick={startEditing}>
            <Pencil /> Edit
          </Button>
        )}
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium">
            {languageLabel(lesson.language_code)}
          </span>
          <span>{format(new Date(lesson.created_at), 'MMMM d, yyyy')}</span>
        </div>
        {editing ? (
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="e.g. Saying good morning"
              className="h-12 text-lg"
            />
          </div>
        ) : (
          <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">
            {lessonTitle(lesson)}
          </h1>
        )}
      </header>

      <AudioPlayer path={session?.raw_audio_uri ?? null} speaker={teacher?.display_name} />

      {editing ? (
        <>
          <section className="space-y-2">
            <Label htmlFor="transcript">What they said</Label>
            <Textarea
              id="transcript"
              value={transcriptDraft}
              onChange={(e) => setTranscriptDraft(e.target.value)}
              rows={Math.max(4, Math.min(14, transcriptDraft.split('\n').length + 2))}
              className="text-base"
            />
          </section>
          <section className="space-y-2">
            <Label htmlFor="translation">In English</Label>
            <Textarea
              id="translation"
              value={translationDraft}
              onChange={(e) => setTranslationDraft(e.target.value)}
              placeholder="Claude's translation will appear here."
              rows={Math.max(4, Math.min(14, translationDraft.split('\n').length + 2))}
              className="text-base"
            />
          </section>

          <div className="sticky bottom-24 z-10 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 shadow-lg sm:bottom-4">
            <p className="pl-2 text-sm text-muted-foreground">
              {saveMsg ?? (dirty ? 'Unsaved changes' : 'No changes yet')}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={saveEdits} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </>
      ) : study ? (
        <>
          <Link
            to={`/lessons/${lesson.id}/practice`}
            className="group flex items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground shadow-md transition hover:shadow-lg active:scale-[0.99]"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15">
              <GraduationCap className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-heading text-xl font-semibold">Practise this lesson</span>
              <span className="block text-sm opacity-85">
                Listen, repeat and record yourself, one phrase at a time
              </span>
            </span>
            <ChevronRight className="h-6 w-6 shrink-0 transition-transform group-hover:translate-x-1" />
          </Link>

          <PhraseList study={study} audioUrl={audioUrl} />

          <details className="group rounded-2xl border border-border p-4">
            <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground">
              Full transcript and translation
            </summary>
            <div className="mt-4 space-y-4">
              <p className="whitespace-pre-wrap text-lg leading-relaxed">{lesson.transcript}</p>
              {lesson.translation && (
                <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground italic">
                  {lesson.translation}
                </p>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => prepareStudy(true)}
                disabled={preparing}
                className="-ml-2 text-muted-foreground"
              >
                <RefreshCw className={preparing ? 'animate-spin' : undefined} />
                {preparing ? 'Rebuilding phrases…' : 'Rebuild phrases'}
              </Button>
              {prepareError && <p className="text-sm text-red-600">{prepareError}</p>}
            </div>
          </details>
        </>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground font-sans">
              What they said
            </h2>
            <p className="whitespace-pre-wrap text-xl leading-relaxed">
              {lesson.transcript || 'Transcription still in progress.'}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground font-sans">
              In English
            </h2>
            <p className="whitespace-pre-wrap text-lg leading-relaxed text-muted-foreground italic">
              {lesson.translation || 'No translation yet.'}
            </p>
          </section>

          {lesson.transcript.trim() && (
            <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                <GraduationCap className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-lg font-semibold">Turn this into practice</p>
                <p className="text-sm text-muted-foreground">
                  Split the lesson into short phrases you can replay, repeat and
                  review as flashcards.
                </p>
                {prepareError && <p className="mt-2 text-sm text-red-600">{prepareError}</p>}
              </div>
              <Button onClick={() => prepareStudy(false)} disabled={preparing} size="lg">
                {preparing ? (
                  <>
                    <Loader2 className="animate-spin" /> Preparing…
                  </>
                ) : (
                  'Prepare practice'
                )}
              </Button>
            </section>
          )}
        </>
      )}

      <section className="rounded-2xl border border-accent/25 bg-accent/5 p-5">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles className="h-5 w-5 text-accent" /> Story & context
          </h2>
          {!lesson.cultural_note && (
            <Button size="sm" variant="outline" onClick={generateNote} disabled={fetchingNote}>
              {fetchingNote ? 'Thinking…' : 'Write one'}
            </Button>
          )}
        </div>
        {lesson.cultural_note ? (
          <p className="leading-relaxed">{lesson.cultural_note}</p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Claude can add a short note about the culture or history behind
            this lesson.
          </p>
        )}
        {noteError && <p className="mt-2 text-sm text-red-600">{noteError}</p>}
      </section>

      {!editing && (
        <div className="border-t border-border pt-6">
          <DeleteConfirm
            trigger={
              <Button variant="ghost" className="-ml-3 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950">
                <Trash2 /> Delete this lesson
              </Button>
            }
            title="Delete this lesson?"
            description="This permanently deletes the recording, the written words, the translation and the practice cards for this lesson. Nothing is kept, and it cannot be undone."
            onConfirm={handleDelete}
          />
        </div>
      )}
    </div>
  )
}
