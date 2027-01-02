import { CircleCheck, CircleX } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The verdict under an answered question, the same in the test, the practice, the review and the mistake notebook:
 * an icon and a sentence in the verdict's colour on a tint of it, then whatever explains it (the note on the mistake,
 * the solution). The sentence says the verdict in words, so the colour and the icon are never the only signal.
 * `right` = green, otherwise red ("not yet, try again" is red too: the pick was wrong).
 */
export function VerdictPanel({ right, title, children, testId, className }: {
  right: boolean
  title: React.ReactNode
  children?: React.ReactNode
  testId?: string
  className?: string
}) {
  const Icon = right ? CircleCheck : CircleX
  return (
    <div
      data-testid={testId}
      data-verdict={right ? 'right' : 'wrong'}
      role="status"
      className={cn(
        'feedback-in space-y-2 rounded-xl border p-3 text-sm',
        right ? 'border-success/40 bg-success-soft' : 'border-destructive/30 bg-destructive-soft',
        className,
      )}
    >
      <p className={cn('flex items-start gap-2 font-semibold', right ? 'text-success-foreground' : 'text-destructive')}>
        <Icon aria-hidden="true" className="verdict-icon mt-px size-5 shrink-0" />
        <span>{title}</span>
      </p>
      {children && <div className="space-y-2 sm:pl-7">{children}</div>}
    </div>
  )
}

/**
 * The mark at the end of an answer row once it is checked: a round check on the right answer, a cross on a wrong
 * pick, each with words for a screen reader.
 */
export function OptionVerdict({ right }: { right: boolean }) {
  const Icon = right ? CircleCheck : CircleX
  return (
    <span className={cn('ml-auto shrink-0', right ? 'text-success-foreground' : 'text-destructive')}>
      <Icon aria-hidden="true" className="verdict-icon size-5" />
      <span className="sr-only">{right ? ' (răspunsul corect)' : ' (alegerea ta, greșită)'}</span>
    </span>
  )
}

/** The small check or cross in front of "Răspunsul tău:" on a graded paper, with the verdict in words for a reader. */
export function ResultMark({ right }: { right: boolean }) {
  const Icon = right ? CircleCheck : CircleX
  return (
    <>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="sr-only">{right ? '(corect) ' : '(greșit) '}</span>
    </>
  )
}
