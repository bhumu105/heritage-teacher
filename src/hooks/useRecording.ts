import { useCallback, useRef, useState } from 'react'
import {
  createLevelMeter,
  fileExtensionFor,
  mixStreams,
  pickMimeType,
  requestMicrophone,
  stopStream,
} from '@/lib/audio'

export type RecordingState = 'idle' | 'recording' | 'stopped' | 'error'

export interface RecordingResult {
  blob: Blob
  mimeType: string
  extension: string
  durationSeconds: number
}

/**
 * Minimal MediaRecorder wrapper. Exposes `level` (0..1) during recording so
 * the UI can show a live "we are listening" meter. Consumer calls start()
 * to begin and stop() which returns a promise that resolves when the
 * recorder has finalised the blob.
 *
 * Pass `callStream` (from requestCallAudio) to record a call: the far side's
 * audio is mixed with the mic so both voices land in one file. The hook never
 * stops the call stream — its owner does, so it can be reused across clips.
 */
export function useRecording(callStream?: MediaStream | null) {
  const [state, setState] = useState<RecordingState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [level, setLevel] = useState(0)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const startedAtRef = useRef<number>(0)
  const resolveRef = useRef<((r: RecordingResult) => void) | null>(null)
  const disposeMeterRef = useRef<(() => void) | null>(null)
  const disposeMixerRef = useRef<(() => void) | null>(null)

  const start = useCallback(async () => {
    try {
      setError(null)
      const mic = await requestMicrophone()
      let stream = mic
      if (callStream && callStream.getAudioTracks().some((t) => t.readyState === 'live')) {
        const mixed = mixStreams(mic, callStream)
        disposeMixerRef.current = mixed.dispose
        stream = mixed.stream
      }
      const mimeType = pickMimeType()
      const rec = new MediaRecorder(stream, { mimeType })
      chunksRef.current = []
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType })
        const durationSeconds = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        )
        disposeMeterRef.current?.()
        disposeMeterRef.current = null
        disposeMixerRef.current?.()
        disposeMixerRef.current = null
        stopStream(mic)
        streamRef.current = null
        recorderRef.current = null
        setLevel(0)
        setState('stopped')
        resolveRef.current?.({
          blob,
          mimeType,
          extension: fileExtensionFor(mimeType),
          durationSeconds,
        })
        resolveRef.current = null
      }
      streamRef.current = mic
      recorderRef.current = rec
      startedAtRef.current = Date.now()
      disposeMeterRef.current = createLevelMeter(stream, setLevel)
      rec.start()
      setState('recording')
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      setError(message)
      setState('error')
    }
  }, [callStream])

  const stop = useCallback(() => {
    return new Promise<RecordingResult>((resolve) => {
      resolveRef.current = resolve
      recorderRef.current?.stop()
    })
  }, [])

  const reset = useCallback(() => {
    disposeMeterRef.current?.()
    disposeMeterRef.current = null
    disposeMixerRef.current?.()
    disposeMixerRef.current = null
    if (streamRef.current) stopStream(streamRef.current)
    streamRef.current = null
    recorderRef.current = null
    chunksRef.current = []
    setLevel(0)
    setError(null)
    setState('idle')
  }, [])

  return { state, error, level, start, stop, reset }
}
