import { Flag } from 'lucide-react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { formatClock } from '@/lib/countdown'
import { roCount } from '@/lib/format'
import { cn } from '@/lib/utils'

interface HandInQuestion {
  id: number
  label: string
  answered: boolean
  flagged: boolean
  /** One of its photos looks unreadable (lib/photoCheck). */
  unclear: boolean
}

/**
 * "Trimite lucrarea": in a test it lists the questions still without an answer, those marked "Revin la ea" and those
 * with a photo that looks unreadable (each a button back to it), says when this is the last try, and with questions left
 * empty makes going back the main button.
 */
export function HandInDialog({
  open,
  practice,
  timeUp,
  questions,
  maxAttempts,
  attemptsUsed,
  onConfirm,
  onCancel,
  onJump,
  finalFocus,
}: {
  open: boolean
  practice: boolean
  timeUp: boolean
  /** Every question shown, in paper order. */
  questions: HandInQuestion[]
  maxAttempts: number | null
  attemptsUsed: number
  onConfirm: () => void
  onCancel: () => void
  /** Closes the dialog and takes the student to that question. */
  onJump: (itemId: number) => void
  finalFocus: () => HTMLElement | true
}) {
  const unanswered = questions.filter((q) => !q.answered)
  const askAboutUnanswered = !practice && !timeUp && unanswered.length > 0
  const title = practice
    ? 'Termini exersarea?'
    : timeUp
      ? 'Timpul a expirat'
      : askAboutUnanswered
        ? `Ai ${roCount(unanswered.length, 'întrebare', 'întrebări')} fără răspuns`
        : 'Trimiți lucrarea?'
  // An incomplete hand-in of the last try cannot be made up for with a retake: the dialog says so.
  const triesLeft = maxAttempts !== null ? maxAttempts - attemptsUsed : null
  const lastTryLine = triesLeft === null || triesLeft > 1 ? ''
    : maxAttempts === 1
      ? ' Ai o singură încercare: după ce trimiți, nu mai poți da testul din nou.'
      : ' E ultima ta încercare: după ce trimiți, nu mai poți da testul din nou.'
  // Questions still marked "Revin la ea", in paper order: the hand-in dialog reminds of them.
  const flaggedLeft = !practice && !timeUp ? questions.filter((q) => q.flagged) : []
  const flaggedLine = flaggedLeft.length === 0 ? ''
    : ` Ai marcat să revii la ${flaggedLeft.length === 1 ? 'întrebarea' : 'întrebările'} ${flaggedLeft.map((n) => n.label).join(', ')}.`
  const unclearLeft = !practice && !timeUp ? questions.filter((q) => q.unclear) : []
  const unclearLine = unclearLeft.length === 0 ? ''
    : unclearLeft.length === 1 ? ` Poza de la întrebarea ${unclearLeft[0].label} pare greu de citit.`
      : ` Pozele de la întrebările ${unclearLeft.map((q) => q.label).join(', ')} par greu de citit.`
  const reviewFirst = flaggedLeft[0] ?? unclearLeft[0]
  const body = practice
    ? 'Poți relua exersarea oricând.'
    : timeUp
      ? 'Se trimit răspunsurile salvate la timp.'
      : askAboutUnanswered
        ? `${unanswered.length === 1 ? 'Întrebarea' : 'Întrebările'} ${unanswered.map((u) => u.label).join(', ')} ${
            unanswered.length === 1 ? 'nu are' : 'nu au'
          } răspuns. Le poți completa acum sau poți trimite lucrarea așa. După trimitere nu mai poți modifica nimic.${lastTryLine}${flaggedLine}${unclearLine}`
        : `După trimitere nu mai poți modifica răspunsurile.${flaggedLine}${unclearLine}`

  return (
    <ConfirmDialog
      open={open}
      title={title}
      confirmLabel={practice ? 'Termină exersarea' : askAboutUnanswered ? 'Trimite oricum' : 'Trimite'}
      // With questions left empty the safe way is back to them: that is the main button, handing in the quiet one.
      quietConfirm={askAboutUnanswered}
      onConfirm={onConfirm}
      onCancel={onCancel}
      finalFocus={finalFocus}
      extraAction={
        askAboutUnanswered ? (
          <Button onClick={() => onJump(unanswered[0].id)}>Mergi la întrebarea {unanswered[0].label}</Button>
        ) : reviewFirst && (
          <Button variant="outline" onClick={() => onJump(reviewFirst.id)}>
            Mergi la întrebarea {reviewFirst.label}
          </Button>
        )
      }
    >
      {body}
      {!practice && !timeUp && (unanswered.length > 0 || reviewFirst) && (
        <div data-testid="hand-in-review" className="mt-3 space-y-2">
          {[
            { title: 'Fără răspuns', list: unanswered, marked: false },
            { title: 'Marcate „Revin la ea”', list: flaggedLeft, marked: true },
            { title: 'Poze de verificat', list: unclearLeft, marked: false },
          ].filter((group) => group.list.length > 0).map((group) => (
            <div key={group.title} role="group" aria-label={group.title} className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-foreground">{group.title}:</span>
              {group.list.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Întrebarea ${label}`}
                  onClick={() => onJump(id)}
                  className={cn(
                    'inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border px-2 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:h-11 max-sm:min-w-11',
                    group.marked && 'border-warning bg-warning/15',
                  )}
                >
                  {group.marked && <Flag aria-hidden="true" className="size-3 text-warning" fill="currentColor" />}
                  {label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </ConfirmDialog>
  )
}

/**
 * "Salvează și ieși": on a clock, first that the time keeps running; then, if some answers could not be sent, how
 * many stay on this device - leave anyway, wait some more, or stay.
 */
export function LeaveDialogs({
  askClock,
  unsent,
  timeLeft,
  onLeave,
  onStay,
  onLeaveAnyway,
}: {
  askClock: boolean
  /** Answers still unsent after waiting; null = not asking. */
  unsent: number | null
  /** Seconds left on a timed test, null without a clock. */
  timeLeft: number | null
  onLeave: () => void
  onStay: () => void
  onLeaveAnyway: () => void
}) {
  return (
    <>
      <ConfirmDialog
        open={askClock}
        title="Ieși din test?"
        confirmLabel="Ieși"
        cancelLabel="Rămân"
        onConfirm={onLeave}
        onCancel={onStay}
      >
        Cronometrul nu se oprește{timeLeft !== null ? `: mai ai ${formatClock(timeLeft)}` : ''}. Poți reveni din „Testele
        mele”; dacă nu revii la timp, lucrarea se trimite singură cu ce ai salvat.
      </ConfirmDialog>

      <ConfirmDialog
        open={unsent !== null}
        title={`${unsent === 1 ? '1 răspuns n-a ajuns' : `${unsent} răspunsuri n-au ajuns`} încă la server`}
        confirmLabel="Ieși oricum"
        cancelLabel="Rămân"
        onConfirm={onLeaveAnyway}
        onCancel={onStay}
        extraAction={<Button variant="outline" onClick={onLeave}>Mai așteaptă</Button>}
      >
        Pare că nu ai internet.{' '}
        {unsent === 1
          ? 'Răspunsul rămâne pe acest dispozitiv și se trimite singur'
          : 'Răspunsurile rămân pe acest dispozitiv și se trimit singure'}{' '}
        când redeschizi testul de pe el{timeLeft !== null ? ', dacă mai e timp' : ''}. Ca să fie sigur, așteaptă să revină
        conexiunea.
      </ConfirmDialog>
    </>
  )
}

/** Hand-in found answers that never reached the server: hand in without them, or wait some more. */
export function UnsentDialog({
  unsent,
  onHandIn,
  onCancel,
  onWait,
}: {
  unsent: number | null
  onHandIn: () => void
  onCancel: () => void
  onWait: () => void
}) {
  return (
    <ConfirmDialog
      open={unsent !== null}
      title={`${unsent === 1 ? '1 răspuns n-a ajuns' : `${unsent} răspunsuri n-au ajuns`} la server`}
      confirmLabel="Trimite fără ele"
      onConfirm={onHandIn}
      onCancel={onCancel}
      extraAction={<Button variant="outline" onClick={onWait}>Mai așteaptă</Button>}
    >
      Pare că nu ai internet. Așteaptă să revină conexiunea și încearcă din nou; dacă trimiți acum, întrebările marcate cu
      punct galben se predau fără răspuns.
    </ConfirmDialog>
  )
}

/** The session ended mid-test: the answers wait on this device; sign in again and come back here. */
export function SessionLostDialog({
  open,
  timed,
  onClose,
  onSignIn,
}: {
  open: boolean
  timed: boolean
  onClose: () => void
  onSignIn: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Sesiunea a expirat">
      <p data-testid="session-lost" className="text-sm text-muted-foreground">
        Răspunsurile tale sunt păstrate pe acest dispozitiv și se trimit singure după ce te conectezi din nou; revii
        apoi la acest test.{timed && ' Cronometrul nu se oprește între timp.'}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Mai târziu</Button>
        <Button onClick={onSignIn}>Conectează-te din nou</Button>
      </div>
    </Dialog>
  )
}
