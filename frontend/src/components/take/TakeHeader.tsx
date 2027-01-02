import { InlineIcon } from '@/components/InlineIcon'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EyeOff, GalleryHorizontal, Maximize, Timer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { SaveStatus } from '@/components/take/SaveStatus'
import { formatClock } from '@/lib/countdown'
import { roCount } from '@/lib/format'
import { readHideClock, saveHideClock } from '@/lib/hideClock'
import { TIMER_ANNOUNCEMENTS, TIMER_CLASSES } from '@/lib/useQuizClock'
import { cn } from '@/lib/utils'

type Tone = keyof typeof TIMER_CLASSES

/** What the strip at the top says about the answers: how many are given, and whether they are kept. */
export interface TakeStatus {
  answered: number
  total: number
  pendingCount: number
  online: boolean
  waiting: boolean
  sending: boolean
}

/**
 * The strip fixed at the top, the one place for the state of the paper: the countdown of a timed test (read out at its
 * thresholds) or "Exersare", how many answers are given, and whether they are saved. The student may hide the countdown
 * while there is time enough; from the first warning on it is shown whatever they chose.
 */
export function TopBanner({ timeLeft, timeUp, tone, practice, status }: {
  timeLeft: number | null
  timeUp: boolean
  tone: Tone
  practice: boolean
  status: TakeStatus
}) {
  const [hideClock, setHideClock] = useState(readHideClock)
  const mayHide = !timeUp && tone === 'normal'
  const hidden = mayHide && hideClock
  function switchClock() {
    saveHideClock(!hideClock)
    setHideClock(!hideClock)
  }

  return (
    <div data-testid="take-strip" className={cn('fixed inset-x-0 top-0 z-10 border-b transition-colors', TIMER_CLASSES[tone])}>
      <div className="mx-auto flex h-11 max-w-3xl items-center justify-between gap-3 px-4 text-sm">
        {timeLeft !== null ? (
          <div role="timer" data-testid="quiz-timer" data-tone={tone} className="min-w-0 font-semibold">
            {timeUp ? 'Timpul a expirat — se trimite lucrarea...' : (
              <span className={tone === 'danger' ? 'soft-pulse' : undefined}>
                {hidden ? 'Ceas ascuns' : <><InlineIcon icon={Timer} /><span className="max-sm:sr-only">Timp rămas: </span>{formatClock(timeLeft)}</>}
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
        ) : practice ? (
          <p data-testid="quiz-practice-banner" className="min-w-0 truncate font-semibold">
            Exersare<span className="font-normal max-sm:sr-only"> — răspunsurile se verifică pe loc, fără notă</span>
          </p>
        ) : <span />}
        {/* On the red of the last minute the quiet colours would not read: everything takes the strip's own. */}
        <div className={cn('flex shrink-0 items-center gap-3', tone === 'danger' && '[&_*]:text-inherit')}>
          <SaveStatus online={status.online} waiting={status.waiting} sending={status.sending} answered={status.answered} />
          <p data-testid="quiz-answered" className="tabular-nums">
            {status.answered} / {status.total}
            <span className="max-sm:sr-only"> {practice ? 'întrebări rezolvate' : 'răspunsuri'}</span>
            {status.pendingCount > 0 && <span className="max-sm:sr-only"> · {status.pendingCount} netrimise încă</span>}
          </p>
        </div>
      </div>
      <Progress value={status.answered} max={status.total} label="Cât ai răspuns" valueText={`${status.answered} din ${status.total}`}
                className="h-1 rounded-none" />
      {timeLeft !== null && (
        <div aria-live="polite" className="sr-only" data-testid="quiz-timer-announcement">
          {timeUp ? '' : TIMER_ANNOUNCEMENTS[tone]}
        </div>
      )}
    </div>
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
            className={cn('mt-2', onePerScreen !== null && 'ml-2')}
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
        <p role="alert" data-testid="storage-warning" className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive">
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
            'top-14',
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
