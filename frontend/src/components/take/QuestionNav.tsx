import { Check, CloudOff, Flag, LoaderCircle } from 'lucide-react'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * The bar at the bottom of a test: one button per question (answered filled, the current one ringed, "Revin la ea"
 * flagged, a yellow dot while unsent) that jumps to it, the count and save state, "Salvează și ieși" and the hand-in.
 */
export function QuestionNav({
  questions,
  currentId,
  flagged,
  statusOf,
  buttons,
  onGo,
  practice,
  online,
  waiting,
  pendingCount,
  sending,
  leaving,
  submitting,
  leaveDisabled,
  uploading,
  onLeave,
  onSubmit,
}: {
  questions: { id: number; label: string; answered: boolean }[]
  currentId: number | null
  flagged: Set<number>
  statusOf: (itemId: number) => 'saving' | 'queued' | undefined
  /** The question buttons by id, so the page can keep the current one in view. */
  buttons: Map<number, HTMLButtonElement>
  onGo: (itemId: number) => void
  practice: boolean
  online: boolean
  waiting: boolean
  pendingCount: number
  sending: boolean
  leaving: boolean
  submitting: boolean
  leaveDisabled: boolean
  uploading: boolean
  onLeave: () => void
  onSubmit: () => void
}) {
  const answered = questions.filter((q) => q.answered).length
  // Stays out of the way of the iPhone's home bar: viewport-fit=cover lets the page run under it.
  return (
    // Full width, centred over the question: the test page has no side menu, so nothing to leave room for on the left.
    <div data-testid="quiz-bar" className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/90 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_oklch(0.3_0.05_277/12%)] backdrop-blur-md">
      <div className="mx-auto max-w-3xl space-y-1.5">
        <Progress value={answered} max={questions.length} label="Cât ai răspuns" valueText={`${answered} din ${questions.length}`} />
        <nav aria-label="Întrebări" className="flex gap-1.5 overflow-x-auto p-1">
          {questions.map(({ id, label, answered: done }) => {
            const unsentYet = statusOf(id) !== undefined
            const here = id === currentId
            const marked = flagged.has(id)
            return (
              <button
                key={id}
                ref={(el) => {
                  if (el) buttons.set(id, el)
                  else buttons.delete(id)
                }}
                type="button"
                aria-label={`Întrebarea ${label}, ${done ? 'cu răspuns' : 'fără răspuns'}${marked ? ', marcată să revii' : ''}${unsentYet ? ', netrimis încă' : ''}`}
                aria-current={here ? 'step' : undefined}
                onClick={() => onGo(id)}
                className={cn(
                  'relative h-11 min-w-11 shrink-0 rounded-lg border px-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9 sm:min-w-9',
                  done ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary/40 hover:bg-muted',
                  // Where the student is: a thick outline around the button, whether answered or not.
                  here && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                )}
              >
                {label}
                {marked && (
                  <Flag aria-hidden="true" data-testid="nav-flag" className="absolute -top-1.5 -left-1 size-3.5 text-warning" fill="currentColor" />
                )}
                {unsentYet && (
                  <span aria-hidden="true" className="absolute -top-1 -right-1 size-2.5 rounded-full bg-warning ring-2 ring-background" />
                )}
              </button>
            )
          })}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-center gap-2">
          <p data-testid="quiz-answered" className="text-sm text-muted-foreground">
            {answered} / {questions.length}
            {/* On a phone the words would push the two buttons onto a row of their own: a screen reader still has them. */}
            <span className="max-sm:sr-only"> {practice ? 'întrebări rezolvate' : 'răspunsuri'}</span>
            {pendingCount > 0 && <span className="max-sm:sr-only"> · {pendingCount} netrimise încă</span>}
          </p>
          <SaveStatus online={online} waiting={waiting} sending={sending} answered={answered} />
          </div>
          <div className="ml-auto flex gap-2">
            {/* The only way out of the test: the app header is hidden here, and an installed app may have no Back. */}
            <Button
              variant="outline"
              onClick={onLeave}
              disabled={leaveDisabled}
              title={uploading ? 'Așteaptă să se încarce poza' : undefined}
              data-testid="quiz-leave"
              className="h-11 sm:h-8"
            >
              {leaving ? 'Se salvează...' : 'Salvează și ieși'}
            </Button>
            <Button
              onClick={onSubmit}
              disabled={submitting || leaving || uploading}
              title={uploading ? 'Așteaptă să se încarce poza' : undefined}
              data-testid="quiz-submit"
              className="h-11 sm:h-8"
            >
              {submitting ? 'Se trimite...' : practice ? 'Termină exersarea' : 'Trimite lucrarea'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * The whole paper's state in one word next to the count, so the student never wonders whether their work is kept:
 * "Offline" (sent once the connection is back), "Se salvează…" while something is on its way, "Salvat" otherwise.
 * Only seen: the connection banner and each question's own line already tell a screen reader.
 */
function SaveStatus({ online, waiting, sending, answered }: { online: boolean; waiting: boolean; sending: boolean; answered: number }) {
  const [Icon, text, className] = !online || waiting
    ? [CloudOff, online ? 'Se reîncearcă' : 'Offline', 'text-warning-foreground']
    : sending
      ? [LoaderCircle, 'Se salvează…', 'text-muted-foreground']
      : answered > 0 ? [Check, 'Salvat', 'text-success-foreground'] : [null, '', '']
  if (!Icon) return null
  return (
    <p data-testid="save-status" aria-hidden="true" title={text} className={cn('flex items-center gap-1 text-xs font-medium', className)}>
      <Icon className={cn('size-3.5', Icon === LoaderCircle && 'animate-spin motion-reduce:animate-none')} />
      {/* On a phone the icon alone: with the words the two buttons no longer fit beside the count. */}
      <span className="max-sm:hidden">{text}</span>
    </p>
  )
}

