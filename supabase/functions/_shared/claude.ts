// Claude client shared by the translate / extract-note / study functions.
// Haiku keeps per-lesson cost to a fraction of a cent (see docs/COST.md).

import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0'

export const MODEL = 'claude-haiku-5-5'

export const anthropic = new Anthropic({
  apiKey: Deno.env.get('ANTHROPIC_API_KEY'),
})

export { Anthropic }

/** Joins the text blocks of a response. */
export function responseText(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()
}

/** Human-readable reason for a non-OK stop, or null when the reply is usable. */
export function stopProblem(message: Anthropic.Message): string | null {
  if (message.stop_reason === 'refusal') return 'Claude declined this request.'
  if (message.stop_reason === 'max_tokens') return 'The reply was cut off (too long).'
  return null
}

/** Maps SDK errors to a short string for the `{ error, detail }` payload. */
export function describeError(e: unknown): string {
  if (e instanceof Anthropic.APIError) return `${e.status ?? ''} ${e.message}`.trim()
  return e instanceof Error ? e.message : String(e)
}
