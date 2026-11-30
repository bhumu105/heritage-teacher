import { Link } from 'react-router-dom'
import { ArrowRight, Flame, GraduationCap, Layers, Mic, Sparkles, type LucideIcon } from 'lucide-react'
import type { NextStep } from '@/lib/guide'

interface Props {
  step: NextStep
  teacherName: string | null
  /** Days practised in a row; shown as encouragement when > 0. */
  streak: number
  /** Has the learner already practised today? */
  practisedToday: boolean
}

interface Content {
  icon: LucideIcon
  eyebrow: string
  title: string
  body: string
  cta: string
  to: string
  /** First-run only: the path from nothing to a first practice. */
  steps?: string[]
}

function contentFor(step: NextStep, name: string): Content {
  switch (step.kind) {
    case 'record-first':
      return {
        icon: Mic,
        eyebrow: 'Start here',
        title: `Record ${name}'s first lesson`,
        body: 'A single word or a short story is plenty. It takes about two minutes.',
        cta: 'Record the first lesson',
        to: '/record',
        steps: [
          `${name} says yes on a short recording`,
          'Record a word, a phrase or a story',
          'We write it down, translate it and make practice cards',
        ],
      }
    case 'review':
      return {
        icon: Layers,
        eyebrow: 'Today',
        title: `${step.count} ${step.count === 1 ? 'card' : 'cards'} to review`,
        body: `About ${step.minutes} min, in ${name}'s own voice.`,
        cta: 'Start review',
        to: '/practice/review',
      }
    case 'prepare':
      return {
        icon: Sparkles,
        eyebrow: 'Next step',
        title: `Get ${step.count === 1 ? 'your lesson' : `${step.count} lessons`} ready to practise`,
        body: 'We split each lesson into short phrases with English meanings. It takes a few seconds.',
        cta: 'Prepare practice',
        to: '/practice',
      }
    case 'practise':
      return {
        icon: GraduationCap,
        eyebrow: "You're all caught up",
        title: `Say “${step.title}” out loud`,
        body: `${step.phrases} ${step.phrases === 1 ? 'phrase' : 'phrases'}: listen to ${name}, repeat, and compare.`,
        cta: 'Practise this lesson',
        to: `/lessons/${step.lessonId}/practice`,
      }
    case 'record-more':
      return {
        icon: Mic,
        eyebrow: 'Next step',
        title: 'Record a new lesson',
        body: `Capture ${name} teaching a word, a phrase or a story.`,
        cta: 'Record a lesson',
        to: '/record',
      }
  }
}

/**
 * The Library's lead card: one clear suggestion for what to do right now,
 * instead of a wall of equally loud options. Recording stays one tap away in
 * the navigation, so it only leads here when it really is the next step.
 */
export function NextStepCard({ step, teacherName, streak, practisedToday }: Props) {
  const name = teacherName ?? 'your grandparent'
  const c = contentFor(step, name)
  const Icon = c.icon
  const recordIsPrimary = c.to === '/record'

  return (
    <section
      aria-label="Suggested next step"
      className="overflow-hidden rounded-3xl bg-primary text-primary-foreground shadow-md"
    >
      <div className="space-y-5 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Icon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">{c.eyebrow}</p>
            <h2 className="mt-1 text-2xl font-semibold leading-tight sm:text-3xl">{c.title}</h2>
            <p className="mt-1.5 opacity-85">{c.body}</p>
          </div>
        </div>

        {c.steps && (
          <ol className="space-y-2.5 rounded-2xl bg-primary-foreground/8 p-4">
            {c.steps.map((text, i) => (
              <li key={text} className="flex items-start gap-3 text-sm">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15 text-xs font-semibold">
                  {i + 1}
                </span>
                <span className="pt-0.5 opacity-90">{text}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            to={c.to}
            className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-base font-medium text-accent-foreground shadow-sm transition active:scale-[0.98] hover:brightness-110"
          >
            {c.cta}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          {!recordIsPrimary && (
            <Link
              to="/record"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium opacity-85 transition hover:bg-primary-foreground/10 hover:opacity-100"
            >
              <Mic className="h-4 w-4" /> Record a new lesson
            </Link>
          )}
        </div>
      </div>

      {streak > 0 && (
        <p className="flex items-center gap-2 border-t border-primary-foreground/10 bg-primary-foreground/5 px-6 py-3 text-sm sm:px-8">
          <Flame className="h-4 w-4 shrink-0 text-orange-400" />
          <span>
            <strong>{streak}-day streak.</strong>{' '}
            <span className="opacity-80">
              {practisedToday ? "You've already practised today." : 'Practise today to keep it going.'}
            </span>
          </span>
        </p>
      )}
    </section>
  )
}
