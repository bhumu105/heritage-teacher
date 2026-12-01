# Consent, withdrawal and deletion

What the app does with a teacher's recordings, who can change what, and what
is still undecided. Written so it can be handed to a family or an adviser.

## What is collected

- **Audio**: each lesson, plus a short spoken consent clip at the start of
  every recording session.
- **Text made from the audio**: the transcript, an English translation, an
  optional one-sentence story note, and practice material (phrases and key
  words).
- **Account data**: an email address per family member, the family name, the
  teacher's display name and language.
- **Learner progress**: flashcard progress per learner. A learner's own
  practice recordings never leave their device.

## Where it goes

| What | Where | Why |
|---|---|---|
| Audio files, text, accounts | Supabase (database and file storage), region `us-east-2` (United States) | Storage |
| Audio | OpenAI (Whisper speech-to-text) | To write down what was said |
| Transcript text | Anthropic (Claude) | Translation, story note, practice material |
| The web app itself | Vercel | Hosting |

No recording is used to copy or generate the teacher's voice. That is a hard
rule of the project.

## How consent works

1. A family member confirms in the app that the teacher signed the paper form
   (`public/consent-form-template.md`). This is an honour-system statement:
   the app stores the claim, not the form.
2. The teacher reads a consent sentence aloud at the start of every recording
   session. That clip is stored with the session.
3. Without an active consent, the Record page will not start and the server
   refuses to transcribe.

## Withdrawing consent

- Where: Family, then the teacher's consent card, then "Withdraw consent".
- Who: any family member. Withdrawing only ever makes the app do less.
- Effect: no new recordings can be made. Existing lessons stay until deleted.
- To record again, a family member confirms consent again on the Record page.

## Deleting recordings

Deleting means deleting. The audio file, the consent clip for that session,
the transcript, the translation and the practice material are all removed.
Nothing is kept as a "compliance copy".

| Action | Who | What goes |
|---|---|---|
| Delete one lesson (lesson page) | Any family member | That lesson and its recording session |
| Delete all recordings (consent card) | Family owner | Every lesson of the teacher; consent is withdrawn too |
| Delete the family (Family, danger zone) | Family owner | All of the above, then the family, its members' links and the consent history |

Deletion is done by the `erase-recordings` server function. Files are removed
before database rows, so the app never loses track of audio that still exists.

Not covered by deletion: copies held by OpenAI or Anthropic under their own
retention terms, and backups kept by Supabase. These need checking against
each provider's current terms.

## Consent history

Every time consent is given or withdrawn, and every time recordings are
deleted, a line is added to the consent history (table `consent_events`):
what happened, when, and which family member did it. Family members can read
it. Nobody can edit or delete it through the app; the database writes it.

## Still undecided (needs the builder's answer)

- **Which law applies.** This depends on where the families and the teacher
  live, which is not written down anywhere. Voice recordings of a named person
  are personal data in most privacy laws. If any family is in the EU or UK,
  GDPR or UK GDPR is likely relevant, and storing data in the United States
  and sending it to US providers matters under those laws. This document is
  not legal advice; get advice before inviting families you don't know.
- **Children.** The app does not ask anyone's age. If learners may be
  children, that needs deciding.
- **Proof of consent.** The paper form is not stored. If proof is ever needed,
  uploading a photo of the signed form would be the next step.
- **If the owner refuses.** Only the family owner can delete everything. If a
  teacher wants everything gone and the owner won't do it, there is no path in
  the app; the person running the service would have to do it by hand.
