// Demo mode: visiting /demo swaps the real Supabase client for an in-memory
// fake seeded with a sample family, so the app can be shown without signing
// in and without touching real family data. Nothing leaves the browser, and
// a reload resets everything back to the seed.
//
// The fake implements only the slice of supabase-js this app actually uses.

const DEMO_KEY = 'heritage-teacher:demo'

function detectDemo(): boolean {
  const onDemoRoute = window.location.pathname.startsWith('/demo')
  try {
    if (onDemoRoute) sessionStorage.setItem(DEMO_KEY, '1')
    return sessionStorage.getItem(DEMO_KEY) === '1'
  } catch {
    return onDemoRoute
  }
}

export const IS_DEMO = detectDemo()

export function exitDemo() {
  try {
    sessionStorage.removeItem(DEMO_KEY)
  } catch {
    // ignore — reload below still leaves the demo route
  }
  window.location.href = '/login'
}

// ----- Seed data -----

type Row = Record<string, unknown>
type Db = Record<string, Row[]>

const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001'
const FAMILY_ID = '00000000-0000-4000-8000-0000000000f1'
const TEACHER_ID = '00000000-0000-4000-8000-0000000000a1'

const DEMO_USER = {
  id: DEMO_USER_ID,
  email: 'demo@heritage-teacher.app',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
}

const DEMO_SESSION = {
  access_token: 'demo',
  refresh_token: 'demo',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: DEMO_USER,
}

function daysAgo(days: number, hour = 10): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

type Ph = [text: string, translation: string]
type Wd = [term: string, meaning: string, phrase: number]

function study(phrases: Ph[], words: Wd[]) {
  return {
    version: 1,
    phrases: phrases.map(([text, translation]) => ({ start: null, end: null, text, translation })),
    words: words.map(([term, meaning, phrase]) => ({ term, meaning, phrase })),
    built_at: new Date().toISOString(),
  }
}

const SEED_LESSONS = [
  {
    title: 'Saying good morning',
    transcript: 'Dobro jutro! Kako si danas? Ja sam dobro, hvala.',
    translation: "Good morning! How are you today? I'm fine, thank you.",
    cultural_note:
      "'Dobro jutro' is used until mid-morning, after which people switch to 'Dobar dan' (good day).",
    study: study(
      [
        ['Dobro jutro!', 'Good morning!'],
        ['Kako si danas?', 'How are you today?'],
        ['Ja sam dobro, hvala.', "I'm fine, thank you."],
      ],
      [
        ['jutro', 'morning', 0],
        ['danas', 'today', 1],
        ['dobro', 'good, well', 2],
        ['hvala', 'thank you', 2],
      ]
    ),
    days: 2,
  },
  {
    title: "Grandma's walnut roll",
    transcript:
      'Za orehnjaču trebaš brašno, mlijeko, kvasac, jaja i puno oraha. Tijesto mora dobro narasti.',
    translation:
      'For the walnut roll you need flour, milk, yeast, eggs and lots of walnuts. The dough has to rise well.',
    cultural_note:
      'Orehnjača is a holiday bake for Christmas and Easter, and most families keep their own version of the filling.',
    study: study(
      [
        [
          'Za orehnjaču trebaš brašno, mlijeko, kvasac, jaja i puno oraha.',
          'For the walnut roll you need flour, milk, yeast, eggs and lots of walnuts.',
        ],
        ['Tijesto mora dobro narasti.', 'The dough has to rise well.'],
      ],
      [
        ['brašno', 'flour', 0],
        ['mlijeko', 'milk', 0],
        ['kvasac', 'yeast', 0],
        ['jaja', 'eggs (jaje)', 0],
        ['oraha', 'walnuts (orah)', 0],
        ['tijesto', 'dough', 1],
      ]
    ),
    days: 5,
  },
  {
    title: null,
    transcript: 'Volim te, dušo moja. Uvijek ćeš imati mjesto kod mene.',
    translation: 'I love you, my dear. You will always have a place with me.',
    cultural_note: null,
    study: null,
    days: 9,
  },
  {
    title: 'Counting to five',
    transcript: 'Jedan, dva, tri, četiri, pet.',
    translation: 'One, two, three, four, five.',
    cultural_note: null,
    study: study(
      [['Jedan, dva, tri, četiri, pet.', 'One, two, three, four, five.']],
      [
        ['jedan', 'one', 0],
        ['dva', 'two', 0],
        ['tri', 'three', 0],
        ['četiri', 'four', 0],
        ['pet', 'five', 0],
      ]
    ),
    days: 14,
  },
  {
    title: 'The village by the sea',
    transcript:
      'Kad sam bila mala, živjeli smo u malom selu blizu mora. Svako jutro smo išli po vodu na izvor.',
    translation:
      'When I was little, we lived in a small village near the sea. Every morning we went to fetch water from the spring.',
    cultural_note:
      'Before running water reached many coastal villages, fetching water from the spring was a daily job, often given to children.',
    study: null,
    days: 21,
  },
]

// Sample results for recordings made during the demo — there's no real
// transcription here, and the demo banner says so.
const DEMO_CAPTURE = {
  transcript: 'Hvala lijepa! Doviđenja, vidimo se sutra.',
  translation: 'Thank you very much! Goodbye, see you tomorrow.',
  cultural_note:
    "'Hvala lijepa' literally means 'beautiful thanks', a warmer way of saying thank you.",
}

const DEMO_CAPTURE_STUDY = study(
  [
    ['Hvala lijepa!', 'Thank you very much!'],
    ['Doviđenja, vidimo se sutra.', 'Goodbye, see you tomorrow.'],
  ],
  [
    ['hvala lijepa', 'thank you very much (lit. "beautiful thanks")', 0],
    ['doviđenja', 'goodbye', 1],
    ['sutra', 'tomorrow', 1],
  ]
)

// Hand-written study material for the two seed lessons that ship without
// it, so "Prepare practice" has something real to show.
const DEMO_PREPARED: Record<string, ReturnType<typeof study>> = {
  'Volim te, dušo moja. Uvijek ćeš imati mjesto kod mene.': study(
    [
      ['Volim te, dušo moja.', 'I love you, my dear.'],
      ['Uvijek ćeš imati mjesto kod mene.', 'You will always have a place with me.'],
    ],
    [
      ['volim te', 'I love you', 0],
      ['dušo moja', 'my dear (lit. "my soul")', 0],
      ['uvijek', 'always', 1],
      ['kod mene', 'with me, at my place', 1],
    ]
  ),
  'Kad sam bila mala, živjeli smo u malom selu blizu mora. Svako jutro smo išli po vodu na izvor.': study(
    [
      [
        'Kad sam bila mala, živjeli smo u malom selu blizu mora.',
        'When I was little, we lived in a small village near the sea.',
      ],
      ['Svako jutro smo išli po vodu na izvor.', 'Every morning we went to fetch water from the spring.'],
    ],
    [
      ['selu', 'village (selo)', 0],
      ['mora', 'sea (more)', 0],
      ['vodu', 'water (voda)', 1],
      ['izvor', 'spring, water source', 1],
    ]
  ),
  [DEMO_CAPTURE.transcript]: DEMO_CAPTURE_STUDY,
}

function seed(): Db {
  const sessions: Row[] = []
  const lessons: Row[] = []
  SEED_LESSONS.forEach((l, i) => {
    const sessionId = `00000000-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`
    sessions.push({
      id: sessionId,
      family_id: FAMILY_ID,
      teacher_id: TEACHER_ID,
      recorded_by: DEMO_USER_ID,
      started_at: daysAgo(l.days),
      duration_seconds: 20 + i * 15,
      consent_clip_uri: null,
      status: 'ready',
      raw_audio_uri: null,
    })
    lessons.push({
      id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
      session_id: sessionId,
      family_id: FAMILY_ID,
      title: l.title,
      transcript: l.transcript,
      translation: l.translation,
      cultural_note: l.cultural_note,
      study: l.study,
      segments: null,
      language_code: 'hr',
      created_at: daysAgo(l.days),
      deleted_at: null,
    })
  })

  return {
    families: [
      { id: FAMILY_ID, name: 'The Novak family', created_by: DEMO_USER_ID, created_at: daysAgo(30) },
    ],
    family_members: [
      { family_id: FAMILY_ID, user_id: DEMO_USER_ID, role: 'owner', added_at: daysAgo(30) },
      { family_id: FAMILY_ID, user_id: '00000000-0000-4000-8000-000000000002', role: 'member', added_at: daysAgo(25) },
      { family_id: FAMILY_ID, user_id: '00000000-0000-4000-8000-000000000003', role: 'member', added_at: daysAgo(12) },
    ],
    teachers: [
      { id: TEACHER_ID, family_id: FAMILY_ID, display_name: 'Baka Ana', native_language: 'hr', created_at: daysAgo(30) },
    ],
    consent_records: [
      {
        id: '00000000-0000-4000-8000-0000000000c0',
        teacher_id: TEACHER_ID,
        scope: 'record',
        granted_at: daysAgo(30),
        granted_via: 'paper-signed',
        evidence_uri: null,
        revoked_at: null,
      },
    ],
    consent_events: [
      consentEvent('granted', { scope: 'record', granted_via: 'paper-signed', created_at: daysAgo(30) }),
    ],
    recording_sessions: sessions,
    lessons,
    family_invites: [],
  }
}

/** A consent-history row, as the database trigger / erase function would write it. */
function consentEvent(kind: 'granted' | 'withdrawn' | 'erased', extra: Row = {}): Row {
  return {
    id: crypto.randomUUID(),
    family_id: FAMILY_ID,
    teacher_id: TEACHER_ID,
    kind,
    scope: null,
    granted_via: null,
    actor: DEMO_USER_ID,
    details: null,
    created_at: new Date().toISOString(),
    ...extra,
  }
}

function defaultsFor(table: string): Row {
  const now = new Date().toISOString()
  switch (table) {
    case 'families':
    case 'teachers':
      return { id: crypto.randomUUID(), created_at: now }
    case 'family_members':
      return { role: 'member', added_at: now }
    case 'consent_records':
      return { id: crypto.randomUUID(), granted_at: now, evidence_uri: null, revoked_at: null }
    case 'recording_sessions':
      return {
        id: crypto.randomUUID(),
        started_at: now,
        duration_seconds: null,
        consent_clip_uri: null,
        raw_audio_uri: null,
        status: 'pending',
      }
    case 'lessons':
      return {
        id: crypto.randomUUID(),
        created_at: now,
        deleted_at: null,
        title: null,
        translation: null,
        cultural_note: null,
        segments: null,
        study: null,
      }
    case 'family_invites':
      return {
        created_at: now,
        expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        consumed_by: null,
        consumed_at: null,
      }
    default:
      return {}
  }
}

// ----- Fake query builder -----

interface Result {
  data: unknown
  error: { message: string; code?: string } | null
}

class Query implements PromiseLike<Result> {
  private op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select'
  private columns = '*'
  private returning = false
  private payload: Row | Row[] | null = null
  private filters: ((r: Row) => boolean)[] = []
  private orderCol: string | null = null
  private ascending = true
  private max: number | null = null
  private mode: 'many' | 'single' | 'maybe' = 'many'

  private readonly db: Db
  private readonly table: string

  constructor(db: Db, table: string) {
    this.db = db
    this.table = table
  }

  select(columns = '*') {
    this.columns = columns
    if (this.op !== 'select') this.returning = true
    return this
  }
  insert(rows: Row | Row[]) {
    this.op = 'insert'
    this.payload = rows
    return this
  }
  upsert(rows: Row | Row[]) {
    this.op = 'upsert'
    this.payload = rows
    return this
  }
  update(patch: Row) {
    this.op = 'update'
    this.payload = patch
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  eq(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value)
    return this
  }
  is(col: string, value: unknown) {
    this.filters.push((r) => (r[col] ?? null) === value)
    return this
  }
  gt(col: string, value: unknown) {
    this.filters.push((r) => String(r[col]) > String(value))
    return this
  }
  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orderCol = col
    this.ascending = opts.ascending ?? true
    return this
  }
  limit(n: number) {
    this.max = n
    return this
  }
  single() {
    this.mode = 'single'
    return this
  }
  maybeSingle() {
    this.mode = 'maybe'
    return this
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onFulfilled, onRejected)
  }

  private run(): Result {
    const rows = (this.db[this.table] ??= [])
    const matches = (r: Row) => this.filters.every((f) => f(r))
    let out: Row[]

    if (this.op === 'insert') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}]
      out = incoming.map((r) => ({ ...defaultsFor(this.table), ...r }))
      rows.push(...out)
      if (this.table === 'consent_records') {
        for (const r of out) {
          ;(this.db.consent_events ??= []).push(
            consentEvent('granted', { scope: r.scope, granted_via: r.granted_via })
          )
        }
      }
      if (!this.returning) return { data: null, error: null }
    } else if (this.op === 'upsert') {
      const key = this.table === 'review_state' ? 'user_id' : 'id'
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload ?? {}]
      out = incoming.map((r) => {
        const existing = rows.find((x) => x[key] === r[key])
        if (existing) return Object.assign(existing, r)
        const row = { ...defaultsFor(this.table), ...r }
        rows.push(row)
        return row
      })
      if (!this.returning) return { data: null, error: null }
    } else if (this.op === 'update') {
      out = rows.filter(matches)
      for (const r of out) {
        const wasActive = r.revoked_at == null
        Object.assign(r, this.payload)
        if (this.table === 'consent_records' && wasActive && r.revoked_at != null) {
          ;(this.db.consent_events ??= []).push(
            consentEvent('withdrawn', { scope: r.scope, granted_via: r.granted_via })
          )
        }
      }
      if (!this.returning) return { data: null, error: null }
    } else if (this.op === 'delete') {
      out = rows.filter(matches)
      this.db[this.table] = rows.filter((r) => !matches(r))
      if (!this.returning) return { data: null, error: null }
    } else {
      out = rows.filter(matches)
    }

    if (this.orderCol) {
      const col = this.orderCol
      const dir = this.ascending ? 1 : -1
      out = [...out].sort((a, b) => (String(a[col]) > String(b[col]) ? dir : -dir))
    }
    if (this.max != null) out = out.slice(0, this.max)
    const projected = out.map((r) => this.project(r))

    if (this.mode === 'single') {
      if (projected.length !== 1) {
        return { data: null, error: { message: 'Row not found', code: 'PGRST116' } }
      }
      return { data: projected[0], error: null }
    }
    if (this.mode === 'maybe') return { data: projected[0] ?? null, error: null }
    return { data: projected, error: null }
  }

  private project(r: Row): Row {
    const cols = this.columns.trim()
    if (cols.includes('recording_sessions')) {
      const session = (this.db.recording_sessions ?? []).find((s) => s.id === r.session_id)
      return { ...r, recording_sessions: session ? { ...session } : null }
    }
    if (cols === '*') return { ...r }
    const picked: Row = {}
    for (const c of cols.split(',').map((s) => s.trim())) picked[c] = r[c]
    return picked
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createDemoClient() {
  const db = seed()
  const audio = new Map<string, string>()

  // Dev-only handle for poking at demo data from the console / browser tests.
  if (import.meta.env.DEV) {
    ;(window as unknown as { __heritageDemo?: unknown }).__heritageDemo = { db, audio }
  }

  const findTeacherLanguage = () =>
    (db.teachers[0]?.native_language as string | undefined) ?? 'hr'

  const channel = {
    on: () => channel,
    subscribe: () => channel,
  }

  return {
    from: (table: string) => new Query(db, table),

    rpc: async (name: string) => {
      if (name === 'consume_family_invite') return { data: FAMILY_ID, error: null }
      return { data: null, error: { message: `Unknown rpc ${name}` } }
    },

    channel: () => channel,
    removeChannel: () => {},

    auth: {
      getSession: async () => ({ data: { session: DEMO_SESSION }, error: null }),
      getUser: async () => ({ data: { user: DEMO_USER }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithOtp: async () => ({ error: null }),
      signInWithPassword: async () => ({ error: null }),
      signUp: async () => ({ error: null }),
      signOut: async () => {
        exitDemo()
        return { error: null }
      },
    },

    storage: {
      from: () => ({
        upload: async (path: string, blob: Blob) => {
          audio.set(path, URL.createObjectURL(blob))
          return { data: { path }, error: null }
        },
        createSignedUrl: async (path: string) => {
          const url = audio.get(path)
          return url
            ? { data: { signedUrl: url }, error: null }
            : { data: null, error: { message: 'Sample lessons in the demo have no audio.' } }
        },
      }),
    },

    functions: {
      invoke: async (name: string, opts: { body?: Row } = {}) => {
        const body = opts.body ?? {}
        if (name === 'transcribe') {
          await sleep(1500)
          const session = db.recording_sessions.find((s) => s.id === body.session_id)
          if (!session) return { data: null, error: { message: 'session not found' } }
          session.status = 'ready'
          const lesson: Row = {
            ...defaultsFor('lessons'),
            session_id: session.id,
            family_id: session.family_id,
            transcript: DEMO_CAPTURE.transcript,
            language_code: findTeacherLanguage(),
          }
          db.lessons.push(lesson)
          return {
            data: {
              lesson_id: lesson.id,
              transcript: lesson.transcript,
              language_code: lesson.language_code,
            },
            error: null,
          }
        }
        if (name === 'erase-recordings') {
          await sleep(900)
          const doomed = body.teacher_id
            ? db.recording_sessions.filter((x) => x.teacher_id === body.teacher_id)
            : db.recording_sessions.filter(
                (x) => x.id === db.lessons.find((l) => l.id === body.lesson_id)?.session_id
              )
          const ids = new Set(doomed.map((x) => x.id))
          const files = doomed.filter((x) => x.raw_audio_uri).length
          db.lessons = db.lessons.filter((l) => !ids.has(l.session_id))
          db.recording_sessions = db.recording_sessions.filter((x) => !ids.has(x.id))
          if (body.teacher_id) {
            for (const c of db.consent_records) {
              if (c.teacher_id === body.teacher_id && c.revoked_at == null) {
                c.revoked_at = new Date().toISOString()
                db.consent_events.push(
                  consentEvent('withdrawn', { scope: c.scope, granted_via: c.granted_via })
                )
              }
            }
          }
          const details = { what: body.teacher_id ? 'all' : 'lesson', sessions: ids.size, files }
          db.consent_events.push(consentEvent('erased', { details }))
          return { data: { erased: details.what, sessions: ids.size, files }, error: null }
        }
        const lesson = db.lessons.find((l) => l.id === body.lesson_id)
        if (!lesson) return { data: null, error: { message: 'lesson not found' } }
        if (name === 'translate') {
          await sleep(1200)
          lesson.translation ??= DEMO_CAPTURE.translation
          return { data: { lesson_id: lesson.id, translation: lesson.translation }, error: null }
        }
        if (name === 'study') {
          if (lesson.study && !body.rebuild) {
            return { data: { lesson_id: lesson.id, study: lesson.study }, error: null }
          }
          await sleep(1400)
          lesson.study = DEMO_PREPARED[String(lesson.transcript)] ?? DEMO_CAPTURE_STUDY
          return { data: { lesson_id: lesson.id, study: lesson.study }, error: null }
        }
        if (name === 'extract-note') {
          await sleep(1200)
          lesson.cultural_note ??= DEMO_CAPTURE.cultural_note
          return { data: { lesson_id: lesson.id, cultural_note: lesson.cultural_note }, error: null }
        }
        return { data: null, error: { message: `Unknown function ${name}` } }
      },
    },
  }
}
