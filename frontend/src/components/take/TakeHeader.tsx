import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EyeOff, GalleryHorizontal, Maximize } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatClock } from '@/lib/countdown'
import { roCount } from '@/lib/format'
import { readHideClock, saveHideClock } from '@/lib/hideClock'
import { TIMER_ANNOUNCEMENTS, TIMER_CLASSES } from '@/lib/useQuizClock'
import { cn } from '@/lib/utils'

type Tone = keyof typeof TIMER_CLASSES

/**
 * The strip fixed at the top: the countdown of a timed test (read out at its thresholds), or "Exersare". The student may
 * hide the countdown while there is time enough; from the first warning on it is shown whatever they chose.
 */
export function TopBanner({ timeLeft, timeUp, tone, practice }: { timeLeft: number | null; timeUp: boolean; tone: Tone; practice: boolean }) {
  const [hideClock, setHideClock] = useState(readHideClock)
  const mayHide = !timeUp && tone === 'normal'
  const hidden = mayHide && hideClock
  function switchClock() {
    saveHideClock(!hideClock)
    setHideClock(!hideClock)
  }

  return (
    <>
      {timeLeft !== null && (
        <>
          <div
            role="timer"
            data-testid="quiz-timer"
            data-tone={tone}
            className={`fixed inset-x-0 top-0 z-10 border-b p-2 text-center text-sm font-semibold transition-colors ${TIMER_CLASSES[tone]}`}
          >
            {timeUp ? 'Timpul a expirat — se trimite lucrarea...' : (
              <span className={tone === 'danger' ? 'soft-pulse' : undefined}>
                {hidden ? 'Ceas ascuns' : `⏱ Timp rămas: ${formatClock(timeLeft)}`}
              </span>
            )}
            {mayHide && (
              <>
                {' · '}
                <button
                  type="button"
                  data-testid="hide-clock"
                  aria-label={hidden ? 'Arată ceasul' : undefined}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                  onClick={switchClock}
                >
                  {hidden ? 'Arată' : 'Ascunde ceasul'}
                </button>
              </>
            )}
          </div>
          <div aria-live="polite" className="sr-only" data-testid="quiz-timer-announcement">
            {timeUp ? '' : TIMER_ANNOUNCEMENTS[tone]}
          </div>
        </>
      )}
      {practice && (
        <div
          data-testid="quiz-practice-banner"
          className="fixed inset-x-0 top-0 z-10 border-b bg-accent p-2 text-center text-sm font-semibold text-accent-foreground"
        >
          Exersare — răspunsurile se verifică pe loc, fără notă
        </div>
      )}
    </>
  )
}

/**
 * Above the questions: the title, "O întrebare pe ecran" and "Ecran complet", how often the student left a graded
 * test (focus mode), a practice of only the mistakes, and the warnings when answers cannot be kept or sent.
 */
export function TakeHeader({
  title,
  description,
  practice,
  timed,
  onePerScreen,
  onSwitchOnePerScreen,
  timesLeft,
  focusTracked,
  practiceOnly,
  storageFailed,
  online,
  waiting,
  pendingCount,
}: {
  title: string
  description: string | null
  practice: boolean
  timed: boolean
  /** Whether one question per screen is on; null = a single question, no switch. */
  onePerScreen: boolean | null
  onSwitchOnePerScreen: () => void
  /** Times the student left a running test (0 shows nothing). */
  timesLeft: number
  focusTracked: boolean
  /** A practice of only some questions: how many, and the link to the whole test. */
  practiceOnly: { count: number; allHref: string } | null
  storageFailed: boolean
  online: boolean
  waiting: boolean
  pendingCount: number
}) {
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
        {onePerScreen !== null && (
          <Button
            variant="outline"
            size="sm"
            aria-pressed={onePerScreen}
            onClick={onSwitchOnePerScreen}
            data-testid="one-per-screen"
            className={cn('mt-2', onePerScreen && 'border-primary bg-primary/10 text-primary')}
          >
            <GalleryHorizontal aria-hidden="true" />
            O întrebare pe ecran
          </Button>
        )}
        {/* Fullscreen only when asked (and where the browser has it: not on an iPhone). */}
        {!practice && typeof document !== 'undefined' && document.fullscreenEnabled && (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 ml-2"
            data-testid="fullscreen"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen?.()
              else void document.documentElement.requestFullscreen?.().catch(() => undefined)
            }}
          >
            <Maximize aria-hidden="true" />
            Ecran complet
          </Button>
        )}
        {timesLeft > 0 && (
          <p data-testid="focus-lost" role="status" className="mt-2 flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-sm text-muted-foreground">
            <EyeOff aria-hidden="true" className="size-4 shrink-0" />
            <span>
              Ai ieșit din test {timesLeft === 1 ? 'o dată' : `de ${timesLeft} ori`}.
              {focusTracked ? ' Profesorul vede câte ieșiri au fost la acest test.' : ' Răspunsurile rămân salvate.'}
            </span>
          </p>
        )}
        {practiceOnly && (
          <p data-testid="practice-only" className="mt-1 text-sm">
            Exersezi doar ce ai greșit: {roCount(practiceOnly.count, 'întrebare', 'întrebări')} ·{' '}
            <Link to={practiceOnly.allHref} replace className="text-primary hover:underline">
              Exersează tot testul
            </Link>
          </p>
        )}
      </div>

      {storageFailed && (
        <p role="alert" data-testid="storage-warning" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          Răspunsurile nu se pot păstra pe acest dispozitiv (memoria browserului e plină sau blocată). Nu închide și nu
          reîncărca pagina până nu se trimit.
        </p>
      )}
      {(!online || waiting) && (
        <div
          role="status"
          data-testid="connection-banner"
          className={cn(
            'sticky z-10 rounded-lg border border-warning/50 bg-[color-mix(in_oklab,var(--warning)_20%,var(--background))] p-3 text-sm font-medium text-foreground',
            timed || practice ? 'top-12' : 'top-2',
          )}
        >
          {online
            ? `Se reîncearcă trimiterea: ${roCount(pendingCount, 'răspuns netrimis', 'răspunsuri netrimise')}.`
            : 'Fără internet — răspunsurile se trimit singure când revine conexiunea.'}
        </div>
      )}
    </>
  )
}
