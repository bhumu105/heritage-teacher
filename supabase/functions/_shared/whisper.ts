// OpenAI Whisper transcription, shared by `transcribe` (new recordings) and
// `study` (backfilling timings for lessons recorded before segments existed).

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY')!

export interface Segment {
  start: number
  end: number
  text: string
}

export type WhisperResult =
  | { ok: true; text: string; language: string | null; segments: Segment[] }
  | { ok: false; detail: string }

/**
 * @param filename  Whisper sniffs the format from the extension, so pass the
 *                  real one (webm from Chrome, m4a from iOS Safari, ogg, …).
 * @param language  ISO 639-1 hint. Pinning it stops Whisper guessing
 *                  Latin/Italian on short clips of e.g. Slovene.
 */
export async function transcribeAudio(
  audio: Blob,
  filename: string,
  language: string | null
): Promise<WhisperResult> {
  const form = new FormData()
  form.append('file', audio, filename)
  form.append('model', 'whisper-1')
  form.append('response_format', 'verbose_json')
  form.append('timestamp_granularities[]', 'segment')
  if (language) form.append('language', language)

  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}` },
    body: form,
  })
  if (!resp.ok) return { ok: false, detail: await resp.text() }

  const data = (await resp.json()) as {
    text: string
    language?: string
    segments?: { start: number; end: number; text: string }[]
  }
  const segments = (data.segments ?? [])
    .map((s) => ({
      start: round2(s.start),
      end: round2(s.end),
      text: s.text.trim(),
    }))
    .filter((s) => s.text.length > 0 && s.end > s.start)

  return { ok: true, text: data.text, language: data.language ?? null, segments }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
