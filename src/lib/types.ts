// Hand-written types that mirror the Supabase schema.
// Regenerate with `supabase gen types typescript --linked > src/lib/database.types.ts`
// once the project is linked — but these by-hand types keep v0 unblocked.

export type UUID = string

export type ConsentScope = 'record' | 'archive' | 'train' | 'voice'
export type ConsentSource = 'paper-signed' | 'verbal-clip' | 'app-checkbox'
export type SessionStatus =
  | 'pending'
  | 'transcribing'
  | 'ready'
  | 'failed'
  | 'deleted'
export type FamilyRole = 'owner' | 'member'

export interface Family {
  id: UUID
  name: string
  created_by: UUID
  created_at: string
}

export interface FamilyMember {
  family_id: UUID
  user_id: UUID
  role: FamilyRole
  added_at: string
}

export interface Teacher {
  id: UUID
  family_id: UUID
  display_name: string
  native_language: string
  created_at: string
}

export interface ConsentRecord {
  id: UUID
  teacher_id: UUID
  scope: ConsentScope
  granted_at: string
  granted_via: ConsentSource
  evidence_uri: string | null
  revoked_at: string | null
}

export type ConsentEventKind = 'granted' | 'withdrawn' | 'erased'

/** One line of the read-only consent history (see migration 0007). */
export interface ConsentEvent {
  id: UUID
  family_id: UUID
  teacher_id: UUID
  kind: ConsentEventKind
  scope: ConsentScope | null
  granted_via: ConsentSource | null
  /** Who did it; null for entries from before the history existed. */
  actor: UUID | null
  /** For 'erased': { what: 'all' | 'lesson', sessions, files }. */
  details: { what?: 'all' | 'lesson'; sessions?: number; files?: number } | null
  created_at: string
}

export interface RecordingSession {
  id: UUID
  family_id: UUID
  teacher_id: UUID
  recorded_by: UUID
  started_at: string
  duration_seconds: number | null
  consent_clip_uri: string | null
  status: SessionStatus
  raw_audio_uri: string | null
}

/** One of Whisper's timed segments, in seconds from the start of the audio. */
export interface WhisperSegment {
  start: number
  end: number
  text: string
}

/** A short, sayable chunk of a lesson. Timings are null when unknown. */
export interface StudyPhrase {
  start: number | null
  end: number | null
  text: string
  translation: string
  /**
   * Identity of this phrase's flashcard. Only set once the family corrects the
   * wording, so the card (and everyone's progress on it) survives the edit.
   * When absent, the identity is derived from `text`.
   */
  key?: string
}

/** A key word or expression; `phrase` indexes into LessonStudy.phrases. */
export interface StudyWord {
  term: string
  meaning: string
  phrase: number
  /** Same idea as StudyPhrase.key, derived from `term` when absent. */
  key?: string
}

/** Study material built by the `study` Edge Function. */
export interface LessonStudy {
  version: 1
  phrases: StudyPhrase[]
  words: StudyWord[]
  built_at?: string
  /** When a family member last corrected the AI's wording, if ever. */
  edited_at?: string
}

export interface Lesson {
  id: UUID
  session_id: UUID
  family_id: UUID
  title: string | null
  transcript: string
  translation: string | null
  cultural_note: string | null
  language_code: string
  created_at: string
  deleted_at: string | null
  /** Added in migration 0005; undefined until it is applied. */
  segments?: WhisperSegment[] | null
  study?: LessonStudy | null
}

export interface FamilyInvite {
  code: string
  family_id: UUID
  created_by: UUID
  created_at: string
  expires_at: string
  consumed_by: UUID | null
  consumed_at: string | null
}

/** One learner's flashcard progress (see lib/review.ts for the shape). */
export interface ReviewStateRow {
  user_id: UUID
  /** Validated with parseReviewState before use. */
  state: unknown
  updated_at: string
}

// Database shape for the typed Supabase client. supabase-js needs each Row to
// be a plain object type (interfaces lack the implicit index signature it
// checks for) and every table to list its Relationships; without both, every
// query resolves to `never`. Regenerate with `supabase gen types typescript`
// if the schema grows much further.
type Plain<T> = { [K in keyof T]: T[K] }

type Table<Row, Relationships extends Relationship[] = []> = {
  Row: Plain<Row>
  Insert: Partial<Plain<Row>>
  Update: Partial<Plain<Row>>
  Relationships: Relationships
}

type Relationship = {
  foreignKeyName: string
  columns: string[]
  isOneToOne?: boolean
  referencedRelation: string
  referencedColumns: string[]
}

export type Database = {
  public: {
    Tables: {
      families: Table<Family>
      family_members: Table<FamilyMember>
      teachers: Table<Teacher>
      consent_records: Table<ConsentRecord>
      recording_sessions: Table<RecordingSession>
      lessons: Table<
        Lesson,
        [
          {
            foreignKeyName: 'lessons_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'recording_sessions'
            referencedColumns: ['id']
          },
        ]
      >
      family_invites: Table<FamilyInvite>
      review_state: Table<ReviewStateRow>
      consent_events: Table<ConsentEvent>
    }
    Views: { [_ in never]: never }
    Functions: {
      consume_family_invite: {
        Args: { invite_code: string }
        Returns: UUID
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
