// Shared HTTP helpers for every Edge Function: CORS + JSON responses.

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
  })
}

/**
 * Handles the CORS preflight and method check, then parses the JSON body.
 * Returns either a ready Response (to send as-is) or the parsed body.
 */
export async function readJsonBody<T>(
  req: Request
): Promise<{ response: Response } | { body: T }> {
  if (req.method === 'OPTIONS') {
    return { response: new Response('ok', { headers: CORS_HEADERS }) }
  }
  if (req.method !== 'POST') {
    return { response: json({ error: 'method_not_allowed' }, 405) }
  }
  try {
    return { body: (await req.json()) as T }
  } catch {
    return { response: json({ error: 'invalid_json' }, 400) }
  }
}
