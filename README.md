# Heritage Teacher

A private web app where grandparents record themselves teaching their language. Whisper transcribes it, Claude translates it and turns it into study material, and the whole family can browse, practise and review the lessons in the grandparent's real voice.

Sibling project to [Bridge](../Bridge%20%3A%20Linkup/). Family-only, no voice cloning, no AI-generated speech: every sound the app plays is the teacher's actual recording.

## What it does

- **Record**: consent clip, then the lesson (mic, or a WhatsApp call on desktop Chrome/Edge).
- **Library**: every lesson as a card with transcript, translation and an optional story note.
- **Phrase by phrase**: each lesson is split into short phrases with English meanings and key words. Tap a phrase to hear just that part of the recording.
- **Add recordings you already have**: voice notes, voice memos and other sound files (MP3, M4A, WAV, OGG, FLAC, WhatsApp `.opus`; up to 25 MB and 30 minutes each, 20 at a time) become lessons, stored exactly as they sound. The teacher still says yes out loud first, in the app or in a voice note.
- **Fix the AI's mistakes**: speech-to-text and translation get things wrong, especially in smaller languages. On a lesson, "Fix a mistake" lets any family member replay each phrase and correct the words, the English or the key words, or remove a phrase the AI made up. Timings and flashcard progress are kept.
- **Practise a lesson**: one phrase at a time. Hear it (slow / 0.8× / normal, repeat), hide the words to train your ear, record yourself and compare with the teacher. Practice recordings never leave the device.
- **Flashcards**: phrases and key words become spaced-repetition cards (Again / Got it / Easy), with a daily streak. Progress is saved on the device straight away and synced to the learner's account, so it follows them between phone and laptop (reviews on two devices are merged, never lost).
- **Family**: invite links, members, and the teacher's consent: withdraw it, permanently delete one lesson or all recordings, and a read-only history of every change. See [docs/CONSENT.md](docs/CONSENT.md).
- **Demo**: `/demo` runs the whole app on sample data with no sign-in.

## Stack

- React 19 + Vite + TypeScript
- Tailwind CSS v4 + shadcn/ui
- Supabase (Postgres, Auth, Storage, Edge Functions)
- OpenAI Whisper API (transcription with phrase timings)
- Anthropic Claude Haiku 5.5 (translation, cultural notes, study material)
- Vercel (hosting)

## Getting started

```bash
pnpm install
cp .env.local.example .env.local   # then fill in the real Supabase values
pnpm dev                            # http://localhost:5173 (or /demo)
```

The project folder lives on an iCloud-synced Desktop, so `node_modules` is a symlink to `node_modules.nosync` (see CLAUDE.md).

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test             # vitest: spaced repetition + study parsing
pnpm build
pnpm check:functions  # deno type-check of the Edge Functions
```

CI (`.github/workflows/ci.yml`) runs all of these on every push and pull request.

## Deploying backend changes

Migrations are applied by hand, never with `supabase db push`. Apply the migration **before** deploying functions that use its columns:

```bash
supabase db query --linked -f supabase/migrations/0005_lesson_study.sql   # also reloads the schema cache
supabase db query --linked -f supabase/migrations/0006_review_state.sql
supabase db query --linked -f supabase/migrations/0007_consent_events.sql
supabase functions deploy transcribe
supabase functions deploy translate
supabase functions deploy extract-note
supabase functions deploy study
supabase functions deploy erase-recordings
```

Every function checks that the caller is a member of the lesson's family before spending API credit.

## Project structure

```
src/
  lib/         supabase client, types, audio, study + spaced-repetition logic, demo data
  components/  RecordButton, LessonCard, PhraseList, PracticeTeaser, ConsentClipPrompt, ui/
  pages/       Login, Onboarding, Record, Library, LessonDetail, PracticeLesson, Practice, Settings, Join
  hooks/       useRecording, useLessons, useTeacher, useLessonAudio (clip player), useReviewState (synced flashcard progress), usePersistentState
supabase/
  migrations/  SQL migrations (schema + Row Level Security)
  functions/   transcribe, translate, extract-note, study, erase-recordings (+ _shared helpers)
```

## Cost ledger

Tracked in [docs/COST.md](docs/COST.md). Target v0 spend is under $50.

## Consent

Non-negotiable. Before recording anyone:
1. Paper form signed by the teacher (template in `public/consent-form-template.md`).
2. Verbal consent clip at the start of every recording.
3. Consent can be withdrawn at any time, and deleting a recording really deletes it (audio included).

No voice cloning or AI-generated speech of any teacher is produced.
