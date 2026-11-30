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
- Don't change RLS for consent work.
- Learner practice recordings stay in the browser. They are never uploaded.

## Local setup quirk (iCloud Desktop)
The project lives on an iCloud-synced Desktop. iCloud offloads files, which makes
`vite build` hang on "transforming…". Dependencies therefore live in
`node_modules.nosync/` (iCloud skips `.nosync`) with `node_modules` as a symlink.
To reinstall: `rm node_modules && pnpm install && mv node_modules node_modules.nosync && ln -s node_modules.nosync node_modules`.

## Stack
React 19 + Vite + Tailwind v4 + shadcn/ui + Supabase (Postgres, Auth, Storage, Edge Functions). Deployed on Vercel.
Repo: github.com/bhumu105/heritage-teacher
