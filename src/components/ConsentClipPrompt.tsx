import { useRef, useState } from 'react'
import { format } from 'date-fns'
import { FileAudio, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LevelMeter } from '@/components/LevelMeter'
import { RecordButton } from '@/components/RecordButton'
import { useRecording, type RecordingResult } from '@/hooks/useRecording'
import { FILE_INPUT_ACCEPT } from '@/lib/audioFile'
import { inspectAudioFile } from '@/lib/pickedAudio'

interface ConsentClipPromptProps {
  teacherName: string
  languageName: string
  /** Fires once the teacher has finished saying the consent line. */
  onCaptured: (result: RecordingResult) => void | Promise<void>
  /** Shared call audio, when recording over a WhatsApp call. */
  callStream?: MediaStream | null
  /**
   * What the teacher agrees to, completing "…and I agree ". Defaults to being
   * recorded while teaching. Used when adding recordings the family already has.
   */
  agreement?: string
  /** Replaces the explanation under the title. */
  description?: string
  /**
   * Also accept a voice note of the teacher saying the line, for when they
   * aren't in the room. Still their own voice saying yes.
   */
  allowVoiceNote?: boolean
}

/** A spoken yes is one sentence; anything much bigger is the wrong file. */
const MAX_VOICE_NOTE_SECONDS = 120

/**
 * The verbal-consent gate that must precede every recording session. A
 * scripted line appears on screen — the teacher reads it, the capture is
 * stored alongside the session as the audible compliance artifact.
 *
 * Max 30 seconds; auto-stops past that to prevent rambling captures.
 */
export function ConsentClipPrompt({
  teacherName,
  languageName,
  onCaptured,
  callStream,
  agreement,
  description,
  allowVoiceNote = false,
}: ConsentClipPromptProps) {
  const { state, error, level, start, stop } = useRecording(callStream)
  const [submitting, setSubmitting] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const today = format(new Date(), 'MMMM d, yyyy')

  const script = `Today is ${today}. I am ${teacherName}, and I agree ${
    agreement ?? `to have my voice recorded while I teach ${languageName} to my family`
  }.`

  async function handleVoiceNote(file: File | undefined) {
    if (!file || submitting) return
    setFileError(null)
    setSubmitting(true)
    const picked = await inspectAudioFile(file)
    if (!picked.ok) {
      setFileError(picked.reason)
      setSubmitting(false)
      return
    }
    const { audio } = picked
    URL.revokeObjectURL(audio.url)
    if (audio.durationSeconds != null && audio.durationSeconds > MAX_VOICE_NOTE_SECONDS) {
      setFileError(
        `That recording is longer than two minutes. Choose the short voice note of ${teacherName} saying the line.`
      )
      setSubmitting(false)
      return
    }
    await onCaptured({
      blob: audio.blob,
      mimeType: audio.blob.type,
      extension: audio.extension,
      durationSeconds: audio.durationSeconds ?? 1,
    })
    setSubmitting(false)
  }

  async function handleStop() {
    if (state !== 'recording' || submitting) return
    setSubmitting(true)
    const result = await stop()
    await onCaptured(result)
    setSubmitting(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>First, {teacherName} says yes</CardTitle>
        <CardDescription className="text-base">
          {description ??
            `Tap the button, have ${teacherName} read this line out loud, then tap again. The clip is kept with the recording as their spoken permission.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <blockquote className="rounded-xl border-l-4 border-accent bg-muted/60 p-5 font-heading text-xl leading-relaxed sm:text-2xl">
          “{script}”
        </blockquote>

        <LevelMeter level={level} active={state === 'recording'} />

        {submitting ? (
          <p className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Saving their permission…
          </p>
        ) : (
          <RecordButton
            onStart={start}
            onStop={handleStop}
            isRecording={state === 'recording'}
            level={level}
            maxSeconds={30}
          />
        )}

        {error && <p className="text-center text-sm text-red-600">{error}</p>}

        {allowVoiceNote && !submitting && state !== 'recording' && (
          <div className="border-t border-border pt-5 text-center">
            <p className="text-sm text-muted-foreground">
              Not together right now? Ask {teacherName} to send a voice note reading the line.
            </p>
            <input
              ref={fileInput}
              type="file"
              accept={FILE_INPUT_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void handleVoiceNote(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => fileInput.current?.click()}
            >
              <FileAudio /> Use their voice note
            </Button>
            {fileError && (
              <p className="mt-3 text-sm text-red-600" role="alert">
                {fileError}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
