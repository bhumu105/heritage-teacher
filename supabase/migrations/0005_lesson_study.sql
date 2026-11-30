-- Study material for the learning features (phrase practice + flashcards).
--
-- segments: Whisper's timed segments, [{ start, end, text }] in seconds.
--           Written by the transcribe function, or backfilled by the study
--           function for lessons recorded before this migration.
-- study:    { version, phrases: [{ start, end, text, translation }],
--             words: [{ term, meaning, phrase }], built_at }.
--           Written by the study function. Cleared when the transcript is
--           edited so it can be rebuilt from the corrected text.
--
-- Columns only: existing lessons RLS policies already cover them.

alter table lessons add column if not exists segments jsonb;
alter table lessons add column if not exists study jsonb;

-- Make the new columns visible to the API straight away.
notify pgrst, 'reload schema';

-- Apply by hand (never `supabase db push`):
--   supabase db query --linked -f supabase/migrations/0005_lesson_study.sql
