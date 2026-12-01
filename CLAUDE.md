# Heritage Teacher

Private family web app: grandparents record themselves teaching their language,
Whisper transcribes, Claude translates and builds study material, and the family
browses, practises and reviews the lessons.

This file is the project's source of truth. (Earlier notes lived in an Obsidian
vault; that is no longer used for this project.)

## Working rules
- Check what already exists before adding a feature. Do not duplicate or rebuild existing functionality.
- After multi-file edits, run `pnpm build` (tsc + vite) and `pnpm test`.
- Supabase migrations are applied by hand (`supabase db query --linked -f <file>`, then reload the PostgREST schema cache). Never `supabase db push`: the CLI migration history is empty and it would re-run 0001.
- Edge Functions must be redeployed after changes: `supabase functions deploy <name>`.

## Hard rules
- No voice cloning, and no AI-generated speech of any teacher. The app archives the real voice only.
- The paper-signed consent attestation is honor-system. It records a claim that a signed form exists, not evidence. Never describe it as stored consent proof.
- Don't change the RLS on `consent_records`. The consent history (`consent_events`) is written only by the database trigger and the `erase-recordings` function; never give clients write access to it.
- Deleting means deleting: lesson, teacher and family deletion go through `erase-recordings`, which removes the audio from Storage. Never keep a "compliance copy" of a deleted recording. See `docs/CONSENT.md`.
- Every recording needs the teacher's spoken yes: `transcribe` refuses a session with no consent clip. Recordings the family already had (`/record/upload`) keep that rule, with the yes said live or sent as a voice note. Don't add a way in that skips it.
- Added sound files are stored as they are. Don't re-encode or "clean up" the teacher's voice.
- Learner practice recordings stay in the browser. They are never uploaded.
- Correcting a lesson must not throw away its practice material. Wording fixes go through `src/lib/studyEdit.ts`, which keeps phrase timings and each flashcard's identity (`key`), so nobody's review progress is lost. Only a full-text rewrite rebuilds the phrases, and the screen warns first.

## Design rules
- One suggestion at a time: the Library leads with a single "next step" (`src/lib/guide.ts`), not a menu of equal options.
- Focus mode: practising a lesson and reviewing flashcards hide the app navigation (`AppShell`) and use `FocusBar` + a pinned `BottomBar`, so the main action is always under the thumb.
- Colour: text and buttons must meet WCAG AA (4.5:1). The accent is tuned for this in `src/index.css`; don't lighten it. Stay inside the palette (no ad-hoc red/green/blue).
- Touch targets are at least 44px tall; the smallest text is 13px (`--text-xs`).
- Buttons and chips are pills; cards are `rounded-2xl`, hero cards `rounded-3xl`.
- Motion is short (200-300ms) and must respect "reduce motion" (handled globally in `index.css`).
- Only one audio source plays at a time (`src/lib/audioBus.ts`).

## Local setup quirk (iCloud Desktop)
The project lives on an iCloud-synced Desktop. iCloud offloads files, which makes
`vite build` hang on "transforming…". Dependencies therefore live in
`node_modules.nosync/` (iCloud skips `.nosync`) with `node_modules` as a symlink.
To reinstall: `rm node_modules && pnpm install && mv node_modules node_modules.nosync && ln -s node_modules.nosync node_modules`.

## Stack
React 19 + Vite + Tailwind v4 + shadcn/ui + Supabase (Postgres, Auth, Storage, Edge Functions). Deployed on Vercel.
Repo: github.com/bhumu105/heritage-teacher
