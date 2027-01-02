import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Confetti } from '@/components/Confetti'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { HomeSection } from '@/components/home/HomeBits'
import { type FirstRunStep } from '@/lib/home'
import { cn } from '@/lib/utils'

/** The teacher pressed "Ascunde": the checklist stays away on this browser. */
export const FIRST_RUN_HIDDEN = 'firstRunHidden'
/** The checklist was shown with a step left: only then is finishing it worth a "Gata!". */
const FIRST_RUN_SEEN = 'firstRunSeen'
/** The "Gata!" card was shown once already. */
const FIRST_RUN_CELEBRATED = 'firstRunCelebrated'

function stored(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function store(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Private mode without storage: the checklist simply comes back next time.
  }
}

interface Props {
  steps: FirstRunStep[]
  /** Put away on the server already (V88, every device). */
  hidden?: boolean
  /** "Ascunde": remembered on the server; the browser remembers it too, so it is gone at once. */
  onHide?: () => void
  /** The one-time card once every step is done. */
  doneText?: string
  /** Keeps the "seen" / "celebrated" marks of a student and a teacher on the same browser apart. */
  storageKey?: string
  /** One line with the next step until "Vezi toți" (the student's Acasă, where the big card comes first). */
  compact?: boolean
}

/**
 * The first run on Acasă while any step is left — the teacher's (T7: class → students → test → homework), the
 * student's and the parent's (A1). Each step ticks itself off from the data; the steps done fold into one green line,
 * the next one carries the button. "Ascunde" puts it away. Finishing the last step, after having seen the list, earns
 * a one-time "Gata!" with confetti.
 */
export function FirstRunChecklist({
  steps,
  hidden: hiddenOnServer = false,
  onHide,
  doneText = 'Clasa, elevii, testul și tema sunt la locul lor.',
  storageKey = '',
  compact = false,
}: Props) {
  const [hidden, setHidden] = useState(() => hiddenOnServer || stored(FIRST_RUN_HIDDEN + storageKey))
  const [expanded, setExpanded] = useState(!compact)
  const done = steps.filter((s) => s.done).length
  const allDone = done === steps.length
  // Decided once, on the first render: re-renders must not flip the card on or off.
  const [celebrate] = useState(
    () => allDone && stored(FIRST_RUN_SEEN + storageKey) && !stored(FIRST_RUN_CELEBRATED + storageKey),
  )

  useEffect(() => {
    if (allDone && celebrate) store(FIRST_RUN_CELEBRATED + storageKey)
    else if (!allDone && !hidden) store(FIRST_RUN_SEEN + storageKey)
  }, [allDone, celebrate, hidden, storageKey])

  if (allDone) {
    if (!celebrate) return null
    return (
      <Card data-testid="first-run-done" className="border-success/40 bg-success-soft">
        <Confetti />
        <CardContent className="flex items-center gap-3 py-4">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success/20 text-success-foreground">
            <Check className="size-5" />
          </span>
          <div>
            <p className="font-semibold">Gata! Totul e pregătit 🎉</p>
            <p className="text-sm text-muted-foreground">{doneText}</p>
          </div>
        </CardContent>
      </Card>
    )
  }
  if (hidden) return null

  const doneSteps = steps.filter((s) => s.done)
  const todo = steps.filter((s) => !s.done)
  const next = todo[0]

  if (!expanded && next) {
    return (
      <Card data-testid="first-run">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
          <p className="min-w-0 text-sm">
            <span className="text-muted-foreground">Primii pași · {done} din {steps.length} · </span>
            <span className="font-medium">{next.label}</span>
          </p>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setExpanded(true)}>Vezi toți</Button>
            <Link to={next.to} className={buttonVariants({ size: 'sm', variant: 'outline' })}>Începe</Link>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <HomeSection
      title="Primii pași"
      action={
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            store(FIRST_RUN_HIDDEN + storageKey)
            setHidden(true)
            onHide?.()
          }}
        >
          Ascunde
        </Button>
      }
    >
      <Card data-testid="first-run">
        <CardContent className="space-y-2 py-3">
          <Progress value={done} max={steps.length} label="Primii pași" valueText={`${done} din ${steps.length}`} />
          <p className="text-xs text-muted-foreground">{done} din {steps.length} făcuți</p>
          {doneSteps.length > 0 && (
            <p data-testid="first-run-done-steps" className="flex items-center gap-2 py-1 text-sm text-success-foreground">
              <Check aria-hidden="true" className="size-4 shrink-0" />
              <span>
                <span className="sr-only">Făcut: </span>
                {doneSteps.map((s) => s.label).join(' · ')}
              </span>
            </p>
          )}
          <ol className="divide-y">
            {todo.map((step) => {
              const isNext = step === next
              return (
                <li
                  key={step.key}
                  data-testid={`first-run-${step.key}`}
                  data-done={false}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                        isNext ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {steps.indexOf(step) + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium">{step.label}</p>
                      <p className="text-sm text-muted-foreground">{step.hint}</p>
                    </div>
                  </div>
                  {isNext && (
                    <Link to={step.to} className={buttonVariants({ size: 'sm' })}>
                      Începe
                    </Link>
                  )}
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
