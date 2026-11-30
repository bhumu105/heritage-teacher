// MediaRecorder + WebAudio helpers. iOS Safari prefers 'audio/mp4'; desktop
// and Android Chrome prefer 'audio/webm;codecs=opus'. Pick the first supported.

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

export function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not available in this browser')
  }
  const supported = PREFERRED_MIME_TYPES.find((t) =>
    MediaRecorder.isTypeSupported(t)
  )
  if (!supported) {
    throw new Error('No supported audio MIME type in this browser')
  }
  return supported
}

export function fileExtensionFor(mimeType: string): string {
  if (mimeType.startsWith('audio/webm')) return 'webm'
  if (mimeType.startsWith('audio/mp4')) return 'm4a'
  if (mimeType.startsWith('audio/ogg')) return 'ogg'
  return 'bin'
}

export async function requestMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('getUserMedia not available')
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  })
}

export function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((t) => t.stop())
}

/**
 * Call capture relies on getDisplayMedia, which exists on desktop browsers
 * only. Phones can't hand another app's call audio to a web page.
 */
export function isCallCaptureSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia
}

/**
 * Ask the user to share the tab/window/screen that's playing the call
 * (WhatsApp Web tab, or the whole screen for the desktop app) and keep only
 * its audio. Browsers require video in the request, so we drop it straight
 * after. Throws a friendly error if the user forgot to tick "Share audio".
 */
export async function requestCallAudio(): Promise<MediaStream> {
  if (!isCallCaptureSupported()) {
    throw new Error('Recording a call only works on a computer, in Chrome or Edge.')
  }
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: {
      // The call is already processed by WhatsApp — don't mangle it again.
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    // Chrome-only hints: offer system audio for screens, hide this tab.
    systemAudio: 'include',
    selfBrowserSurface: 'exclude',
  } as DisplayMediaStreamOptions)
  display.getVideoTracks().forEach((t) => t.stop())
  const audioTracks = display.getAudioTracks()
  if (audioTracks.length === 0) {
    throw new Error(
      'No call sound was shared. Try again and make sure "Share audio" is switched on.'
    )
  }
  return new MediaStream(audioTracks)
}

/**
 * Mix the local mic with the call audio into one stream for MediaRecorder,
 * so both sides of the conversation end up in the same file. Returns a
 * disposer that closes the AudioContext (it does NOT stop either input).
 */
export function mixStreams(
  mic: MediaStream,
  call: MediaStream
): { stream: MediaStream; dispose: () => void } {
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  const dest = ctx.createMediaStreamDestination()
  const micSource = ctx.createMediaStreamSource(mic)
  const callSource = ctx.createMediaStreamSource(call)
  micSource.connect(dest)
  callSource.connect(dest)
  return {
    stream: dest.stream,
    dispose: () => {
      micSource.disconnect()
      callSource.disconnect()
      void ctx.close()
    },
  }
}

/**
 * Attach an RMS-level meter to a live MediaStream. Returns a disposer that
 * stops the rAF loop + tears down the AudioContext. The callback fires at
 * animation-frame rate with a normalised 0..1 level (visual purposes only,
 * not calibrated).
 */
export function createLevelMeter(
  stream: MediaStream,
  onLevel: (level: number) => void
): () => void {
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) {
    // Gracefully no-op on ancient browsers — recording still works, meter just stays flat.
    return () => {}
  }
  const ctx = new AudioCtx()
  const source = ctx.createMediaStreamSource(stream)
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  analyser.smoothingTimeConstant = 0.6
  source.connect(analyser)

  const buffer = new Uint8Array(analyser.fftSize)
  let raf = 0
  let stopped = false

  const tick = () => {
    if (stopped) return
    analyser.getByteTimeDomainData(buffer)
    // Compute RMS of the waveform around the 128 midpoint.
    let sumSquares = 0
    for (let i = 0; i < buffer.length; i++) {
      const v = (buffer[i] - 128) / 128
      sumSquares += v * v
    }
    const rms = Math.sqrt(sumSquares / buffer.length)
    // Visual polish: compress the dynamic range so quiet-room noise doesn't
    // look identical to actually-speaking volume.
    const level = Math.min(1, rms * 2.2)
    onLevel(level)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)

  return () => {
    stopped = true
    cancelAnimationFrame(raf)
    source.disconnect()
    analyser.disconnect()
    void ctx.close()
  }
}
