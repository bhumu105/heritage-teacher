import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { CircleCheck, CirclePause, FileText, History, ShieldOff, Trash2 } from 'lucide-react'
import { DeleteConfirm } from '@/components/DeleteConfirm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { describeEvent } from '@/lib/consentHistory'
import { eraseAllRecordings, listConsentEvents, withdrawConsent } from '@/lib/consents'
import { languageLabel } from '@/lib/languages'
import type { ConsentEvent, Teacher } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Props {
  teacher: Teacher | null
  loading: boolean
  /** Is there an active consent to record right now? */
  canRecord: boolean
  isOwner: boolean
  viewerId: string | null
  /** Called after consent changes or recordings are erased. */
  onChanged: () => Promise<void>
}

/**
 * Everything about the teacher's consent in one place: whether recording is
 * allowed, how to withdraw it, how to delete what was recorded, and a history
 * of every change. The history is read-only; the database writes it.
 */
export function ConsentPanel({ teacher, loading, canRecord, isOwner, viewerId, onChanged }: Props) {
  const [events, setEvents] = useState<ConsentEvent[]>([])
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const teacherId = teacher?.id ?? null

  const refreshEvents = useCallback(async () => {
    if (teacherId) setEvents(await listConsentEvents(teacherId))
  }, [teacherId])

  useEffect(() => {
    if (!teacherId) return
    let active = true
    listConsentEvents(teacherId).then((rows) => active && setEvents(rows))
    return () => {
      active = false
    }
  }, [teacherId])

  if (!teacher) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{loading ? 'Loading…' : 'No teacher yet'}</CardTitle>
        </CardHeader>
      </Card>
    )
  }

  const name = teacher.display_name

  async function handleWithdraw() {
    if (!teacherId) return
    setWithdrawing(true)
    setError(null)
    const err = await withdrawConsent(teacherId)
    setWithdrawing(false)
    if (err) {
      setError(`Could not withdraw consent: ${err}`)
      return
    }
    setWithdrawOpen(false)
    setNotice(`Consent withdrawn. No new recordings of ${name} can be made.`)
    await onChanged()
    await refreshEvents()
  }

  async function handleEraseAll(): Promise<string | null> {
    if (!teacherId) return 'No teacher loaded.'
    const { error: err } = await eraseAllRecordings(teacherId)
    if (err) return err
    setNotice(`All recordings of ${name} were permanently deleted, and consent was withdrawn.`)
    await onChanged()
    await refreshEvents()
    return null
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{name}'s consent</CardTitle>
        <CardDescription>
          {name} teaches {languageLabel(teacher.native_language)}. Nothing is recorded without their
          agreement, and they can change their mind at any time.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Where things stand */}
        <div
          className={cn(
            'flex items-start gap-3 rounded-2xl border p-4',
            canRecord ? 'border-accent/40 bg-accent/10' : 'border-border bg-muted'
          )}
          role="status"
        >
          {canRecord ? (
            <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          ) : (
            <CirclePause className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0">
            <p className="font-medium">
              {canRecord ? 'Recording is allowed' : 'Recording is paused'}
            </p>
            <p className="text-sm text-muted-foreground">
              {canRecord
                ? `Consent to record ${name} is on file. The history below shows how and when it was given. The signed form itself isn't stored in the app.`
                : `There is no consent on file for ${name}, so no new recordings can be made.`}
            </p>
          </div>
        </div>

        {notice && (
          <p className="rounded-2xl bg-muted px-4 py-3 text-sm" role="status">
            {notice}
          </p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex flex-wrap gap-3">
          {canRecord ? (
            <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <ShieldOff /> Withdraw consent
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Withdraw {name}'s consent?</DialogTitle>
                  <DialogDescription>
                    No new recordings of {name} can be made until consent is given again. Lessons
                    already recorded stay in the family library; you can delete them separately.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setWithdrawOpen(false)} disabled={withdrawing}>
                    Cancel
                  </Button>
                  <Button onClick={handleWithdraw} disabled={withdrawing}>
                    {withdrawing ? 'Withdrawing…' : 'Withdraw consent'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          ) : (
            <Button asChild>
              <Link to="/record">Give consent to record</Link>
            </Button>
          )}
          <Button asChild variant="ghost">
            <a href="/consent-form-template.md" target="_blank" rel="noreferrer">
              <FileText /> Consent form
            </a>
          </Button>
        </div>

        {/* Deleting what was recorded */}
        <div className="space-y-3 rounded-2xl border border-border p-4">
          <div>
            <p className="font-medium">Delete {name}'s recordings</p>
            <p className="text-sm text-muted-foreground">
              To delete one lesson, open it and choose “Delete this lesson”. Deleting removes the
              audio, the written words and the translation for good.
            </p>
          </div>
          {isOwner ? (
            <DeleteConfirm
              trigger={
                <Button variant="destructive">
                  <Trash2 /> Delete all recordings
                </Button>
              }
              title={`Delete every recording of ${name}?`}
              description={`This permanently deletes all of ${name}'s lessons: the audio, the spoken consent clips, the written words, translations and practice cards. It also withdraws consent. It cannot be undone. To confirm, type the name exactly: "${name}".`}
              confirmWord={name}
              onConfirm={handleEraseAll}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Only the family owner can delete all recordings at once.
            </p>
          )}
        </div>

        {/* History */}
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            <History className="h-4 w-4" /> Consent history
          </h3>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing yet. Every time consent is given or withdrawn, or recordings are deleted, it
              is listed here.
            </p>
          ) : (
            <ol className="space-y-2">
              {events.map((e) => {
                const line = describeEvent(e, viewerId)
                return (
                  <li key={e.id} className="flex items-start gap-3 rounded-2xl bg-muted/60 px-4 py-3">
                    <span
                      className={cn(
                        'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full',
                        line.tone === 'given' && 'bg-accent',
                        line.tone === 'withdrawn' && 'bg-muted-foreground',
                        line.tone === 'erased' && 'bg-destructive'
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{line.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(e.created_at), "d MMM yyyy 'at' HH:mm")}
                        {line.who && ` · by ${line.who}`}
                        {line.detail && ` · ${line.detail}`}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
          <p className="text-xs text-muted-foreground">
            This list is kept by the system and can't be edited.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
