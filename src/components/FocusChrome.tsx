import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'

interface FocusBarProps {
  /** Where the close button goes. */
  closeTo: string
  closeLabel: string
  /** Runs as the close button is pressed, before navigating. */
  onClose?: () => void
  /** 1-based position and total, for the progress bar and counter. */
  current: number
  total: number
  /** Optional context, e.g. the lesson title. Hidden on narrow screens. */
  title?: string
}

/**
 * Slim top bar for focused tasks (practising a lesson, reviewing flashcards):
 * a way out, how far along you are, and nothing else. Replaces the app's
 * header and tab bar, which AppShell hides on these routes.
 */
export function FocusBar({ closeTo, closeLabel, onClose, current, total, title }: FocusBarProps) {
  const pct = total > 0 ? Math.min(100, (current / total) * 100) : 0
  return (
    <header className="flex items-center gap-3">
      <Link
        to={closeTo}
        onClick={onClose}
        aria-label={closeLabel}
        className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-5 w-5" />
      </Link>
      <div className="min-w-0 flex-1">
        {title && (
          <p className="mb-1.5 hidden truncate text-sm font-medium text-muted-foreground sm:block">
            {title}
          </p>
        )}
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={current}
          aria-label="Progress"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
        {current} / {total}
      </span>
    </header>
  )
}

/**
 * Action bar pinned to the bottom of the screen, so the main action is always
 * under the thumb. Pages using it should add bottom padding (pb-28) so their
 * content can scroll clear of it.
 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto max-w-2xl px-4 py-3">{children}</div>
    </div>
  )
}
