import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Props {
  steps: readonly string[]
  /** Index of the step being worked on. */
  current: number
  /** Everything is finished: every step shows as done. */
  allDone?: boolean
}

/** A short row of numbered steps, so people know where they are and what's left. */
export function Stepper({ steps, current, allDone = false }: Props) {
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current || allDone
        const active = i === current && !allDone
        return (
          <li
            key={label}
            className="flex flex-1 items-center gap-2"
            aria-current={active ? 'step' : undefined}
          >
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                done && 'bg-green-600 text-white',
                active && 'bg-accent text-accent-foreground',
                !done && !active && 'bg-muted text-muted-foreground'
              )}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cn('text-sm', active ? 'font-medium' : 'text-muted-foreground')}>
              {label}
            </span>
            {i < steps.length - 1 && <span className="h-px flex-1 bg-border" />}
          </li>
        )
      })}
    </ol>
  )
}
