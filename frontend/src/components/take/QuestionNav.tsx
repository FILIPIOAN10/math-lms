import { Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * The bar at the bottom of a test: one button per question (answered filled, the current one ringed, "Revin la ea"
 * flagged, a yellow dot while unsent) that jumps to it, "Salvează și ieși" and the hand-in. The clock, the count and the
 * save state are all in the strip at the top (TopBanner).
 */
export function QuestionNav({
  questions,
  currentId,
  flagged,
  statusOf,
  buttons,
  onGo,
  practice,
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
  leaving: boolean
  submitting: boolean
  leaveDisabled: boolean
  uploading: boolean
  onLeave: () => void
  onSubmit: () => void
}) {
  // Stays out of the way of the iPhone's home bar: viewport-fit=cover lets the page run under it.
  return (
    // Full width, centred over the question: the test page has no side menu, so nothing to leave room for on the left.
    <div data-testid="quiz-bar" className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/90 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_oklch(0.3_0.05_277/12%)] backdrop-blur-md">
      <div className="mx-auto flex max-w-3xl flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Întrebări" className="flex min-w-0 gap-1.5 overflow-x-auto p-1">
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
                  'relative h-11 min-w-11 shrink-0 rounded-lg border px-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9 sm:min-w-9 touch:h-11 touch:min-w-11',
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
          <div className="flex shrink-0 gap-2 max-sm:[&>*]:flex-1">
            {/* The only way out of the test: the app header is hidden here, and an installed app may have no Back. */}
            <Button
              variant="outline"
              onClick={onLeave}
              disabled={leaveDisabled}
              title={uploading ? 'Așteaptă să se încarce poza' : undefined}
              data-testid="quiz-leave"
              className="h-11 sm:h-9 touch:h-11"
            >
              {leaving ? 'Se salvează...' : 'Salvează și ieși'}
            </Button>
            <Button
              onClick={onSubmit}
              disabled={submitting || leaving || uploading}
              title={uploading ? 'Așteaptă să se încarce poza' : undefined}
              data-testid="quiz-submit"
              className="h-11 sm:h-9 touch:h-11"
            >
              {submitting ? 'Se trimite...' : practice ? 'Termină exersarea' : 'Trimite lucrarea'}
            </Button>
          </div>
      </div>
    </div>
  )
}
