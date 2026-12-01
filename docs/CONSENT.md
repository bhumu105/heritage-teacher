# Consent, withdrawal and deletion

What the app does with a teacher's recordings, who can change what, and what
is still undecided. Written so it can be handed to a family or an adviser.

## What is collected

- **Audio**: each lesson, plus a short spoken consent clip at the start of
  every recording session. A lesson is either recorded in the app or made from
  a sound file the family already had (a voice note, a voice memo). Added
  files are stored as they are, with no re-encoding.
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

### Recordings the family already had

A family member can add existing sound files ("Add recordings you have" on the
Record page). The same two steps apply, with one difference in step 2:

- The teacher says yes out loud to adding them: "…I agree that these
  recordings of my voice can be added to my family's lessons." They can say it
  into the app, or send it as a voice note that the family member adds.
- One spoken yes covers the files added in that sitting. A copy of the clip is
  stored with each lesson made from them, so every lesson still has its own.
- The server rule is unchanged: no spoken consent clip, no transcription.

Like the paper form, the clip is not verified. The app stores it; it does not
check whose voice it is or what was said.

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
- **Recordings of someone who can't say yes.** Old recordings can only be
  added after the teacher says yes out loud. There is no path for a teacher
  who has died or can no longer agree. That is on purpose for now; whether a
  family may add such recordings, and on whose say-so, needs deciding.
- **Other voices.** A voice note or a recorded call can include people other
  than the teacher. Nobody is asked for their agreement except the teacher.
