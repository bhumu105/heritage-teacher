-- Flashcard progress synced across a learner's devices.
--
-- One row per user holding their whole spaced-repetition state as jsonb
-- ({ version, cards: { [cardId]: { box, due, reviews, lapses, first, last } },
--    days: ['YYYY-MM-DD', …] }). The app keeps a local copy and merges the two
-- card by card (latest review wins, practice days are unioned), so reviewing
-- on two devices never loses progress.
--
-- Private to each learner: nobody else in the family can read or change it.

create table if not exists review_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table review_state enable row level security;

drop policy if exists review_state_own on review_state;
create policy review_state_own on review_state for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Make the new table visible to the API straight away.
notify pgrst, 'reload schema';

-- Apply by hand (never `supabase db push`):
--   supabase db query --linked -f supabase/migrations/0006_review_state.sql
