import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { BookOpen, GraduationCap, Mic, Settings } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { exitDemo, IS_DEMO } from '@/lib/demo'
import { fetchFamily } from '@/lib/settings'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/library', label: 'Lessons', icon: BookOpen, match: ['/library', '/lessons'] },
  { to: '/record', label: 'Record', icon: Mic, match: ['/record'] },
  { to: '/practice', label: 'Practice', icon: GraduationCap, match: ['/practice', '/lessons/*/practice'] },
  { to: '/settings', label: 'Family', icon: Settings, match: ['/settings'] },
]

/**
 * Persistent chrome for every signed-in page: a top bar with the family name
 * and, on phones, a bottom tab bar so Record is always one thumb-tap away.
 */
export function AppShell() {
  const { familyId } = useAuth()
  const { pathname } = useLocation()
  const [familyName, setFamilyName] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!familyId) return
    fetchFamily(familyId).then((fam) => {
      if (active) setFamilyName(fam?.name ?? null)
    })
    return () => {
      active = false
    }
  }, [familyId])

  // Lesson practice (/lessons/:id/practice) belongs to the Practice tab, not Lessons.
  const inLessonPractice = /^\/lessons\/[^/]+\/practice/.test(pathname)
  const isActive = (match: string[]) =>
    match.some((m) =>
      m === '/lessons/*/practice'
        ? inLessonPractice
        : pathname.startsWith(m) && !(m === '/lessons' && inLessonPractice)
    )

  // Focus mode: practising a lesson or reviewing flashcards gets the whole
  // screen. Those pages draw their own slim top bar with a close button.
  if (inLessonPractice || pathname === '/practice/review') {
    return (
      <div className="min-h-svh">
        <main className="mx-auto max-w-2xl px-4 py-4 sm:py-6">
          <Outlet />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-svh pb-24 sm:pb-0">
      {IS_DEMO && (
        <div className="flex items-center justify-center gap-3 bg-primary px-4 py-2 text-center text-xs text-primary-foreground sm:text-sm">
          <span>
            <strong>Demo</strong> · sample family, nothing is saved. New recordings get a sample transcript.
          </span>
          <button type="button" onClick={exitDemo} className="shrink-0 underline underline-offset-2">
            Exit
          </button>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4">
          <Link to="/library" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Mic className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-heading text-lg font-semibold leading-tight">
                {familyName ?? 'Heritage Teacher'}
              </span>
              {familyName && (
                <span className="block text-xs text-muted-foreground">Heritage Teacher</span>
              )}
            </span>
          </Link>

          <nav className="hidden gap-1 sm:flex" aria-label="Main">
            {NAV.map(({ to, label, icon: Icon, match }) => (
              <Link
                key={to}
                to={to}
                className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors',
                  isActive(match)
                    ? to === '/record'
                      ? 'bg-accent text-accent-foreground'
                      : 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Phone tab bar: four equal tabs. Record keeps its colour so it's
          still the easiest thing to find, without breaking the rhythm. */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
        aria-label="Main"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {NAV.map(({ to, label, icon: Icon, match }) => {
            const active = isActive(match)
            const record = to === '/record'
            return (
              <Link
                key={to}
                to={to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                  active ? 'text-foreground' : 'text-muted-foreground'
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                    record
                      ? 'bg-accent text-accent-foreground'
                      : active
                        ? 'bg-muted text-foreground'
                        : 'text-muted-foreground'
                  )}
                >
                  <Icon className="h-5 w-5" />
                </span>
                {label}
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
