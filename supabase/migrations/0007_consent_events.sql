-- Consent history: an append-only log of every time consent was given or
-- withdrawn for a teacher, and every time recordings were erased.
--
-- Clients can READ their family's events but cannot write, change or delete
-- them. Rows are written only by:
--   - the trigger below, whenever a consent_records row is added or revoked
--     (so the app's existing consent flow needs no changes), and
--   - the erase-recordings Edge Function, when recordings are deleted.
--
-- This does not touch the RLS policies on consent_records.

create table if not exists consent_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  teacher_id uuid not null references teachers(id) on delete cascade,
  kind text not null check (kind in ('granted', 'withdrawn', 'erased')),
  -- For granted / withdrawn: which consent, and how it was given.
  scope text check (scope in ('record', 'archive', 'train', 'voice')),
  granted_via text,
  -- Who did it. Null for entries backfilled from before this log existed.
  actor uuid references auth.users(id) on delete set null,
  -- For erased: { "what": "all" | "lesson", "sessions": n, "files": n }.
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists consent_events_teacher_idx
  on consent_events (teacher_id, created_at desc);

alter table consent_events enable row level security;

-- Read-only for family members. No insert / update / delete policies on
-- purpose: nobody can rewrite the history through the API.
drop policy if exists consent_events_read on consent_events;
create policy consent_events_read on consent_events for select
  using (public.is_family_member(family_id));

-- Log grants and withdrawals as they happen.
create or replace function public.log_consent_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fam uuid;
  what text;
begin
  if tg_op = 'INSERT' then
    what := case when new.revoked_at is null then 'granted' else 'withdrawn' end;
  elsif old.revoked_at is null and new.revoked_at is not null then
    what := 'withdrawn';
  elsif old.revoked_at is not null and new.revoked_at is null then
    what := 'granted';
  else
    return new;
  end if;

  select family_id into fam from teachers where id = new.teacher_id;
  if fam is null then
    return new;
  end if;

  insert into consent_events (family_id, teacher_id, kind, scope, granted_via, actor)
  values (fam, new.teacher_id, what, new.scope, new.granted_via, auth.uid());
  return new;
end;
$$;

drop trigger if exists consent_records_log on consent_records;
create trigger consent_records_log
  after insert or update of revoked_at on consent_records
  for each row execute function public.log_consent_event();

-- Backfill what is already known, once: one "granted" per existing consent
-- row, and one "withdrawn" for each that was later revoked.
insert into consent_events (family_id, teacher_id, kind, scope, granted_via, created_at)
select t.family_id, c.teacher_id, 'granted', c.scope, c.granted_via, c.granted_at
from consent_records c
join teachers t on t.id = c.teacher_id
where not exists (select 1 from consent_events);

insert into consent_events (family_id, teacher_id, kind, scope, granted_via, created_at)
select t.family_id, c.teacher_id, 'withdrawn', c.scope, c.granted_via, c.revoked_at
from consent_records c
join teachers t on t.id = c.teacher_id
where c.revoked_at is not null
  and not exists (select 1 from consent_events where kind = 'withdrawn');

-- Make the new table visible to the API straight away.
notify pgrst, 'reload schema';

-- Apply by hand (never `supabase db push`):
--   supabase db query --linked -f supabase/migrations/0007_consent_events.sql
