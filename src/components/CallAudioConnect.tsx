import { useState } from 'react'
import { ChevronDown, Loader2, PhoneCall, PhoneOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isCallCaptureSupported, requestCallAudio } from '@/lib/audio'

interface CallAudioConnectProps {
  teacherName: string
  callStream: MediaStream | null
  onChange: (stream: MediaStream | null) => void
}

/**
 * Optional "they're on a WhatsApp call" mode. Connecting shares the call's
 * audio once; the parent keeps the stream alive across the consent clip and
 * the lesson so the share picker only appears a single time.
 */
export function CallAudioConnect({ teacherName, callStream, onChange }: CallAudioConnectProps) {
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isCallCaptureSupported()) return null

  async function connect() {
    setConnecting(true)
    setError(null)
    try {
      const stream = await requestCallAudio()
      // If the user hits the browser's "Stop sharing" bar, drop back to mic.
      stream.getAudioTracks().forEach((t) =>
        t.addEventListener('ended', () => onChange(null))
      )
      onChange(stream)
    } catch (e) {
      // Cancelling the picker throws NotAllowedError — not worth shouting about.
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setConnecting(false)
    }
  }

  function disconnect() {
    callStream?.getTracks().forEach((t) => t.stop())
    onChange(null)
  }

  if (callStream) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-green-600/40 bg-green-600/10 p-4 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm">
          <span className="font-medium">Call audio connected.</span> {teacherName}'s
          voice from the call will be recorded along with yours.
        </p>
        <Button variant="outline" size="sm" onClick={disconnect}>
          <PhoneOff /> Disconnect
        </Button>
      </div>
    )
  }

  // Collapsed by default: most recordings are in person, and this used to
  // put a dense block of instructions above the one thing the page is for.
  return (
    <details className="group rounded-2xl border border-border bg-card">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <PhoneCall className="h-4 w-4 shrink-0 text-accent" />
        <span className="flex-1">Is {teacherName} on a WhatsApp call? Record the call</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Tap “Connect call audio”.</li>
          <li>
            Pick the WhatsApp Web tab (or your whole screen if you use the
            WhatsApp app) and switch on “Share audio”.
          </li>
          <li>Wear headphones, so {teacherName}'s voice isn't picked up twice.</li>
        </ol>
        <Button variant="outline" onClick={connect} disabled={connecting}>
          {connecting ? <Loader2 className="animate-spin" /> : <PhoneCall />} Connect call audio
        </Button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </details>
  )
}
