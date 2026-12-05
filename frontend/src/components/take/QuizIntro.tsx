import { Link } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { QuizPreview } from '@/lib/api'
import { dueCountdown } from '@/lib/assignments'
import { attemptRule, RETAKE_BLOCK_TEXT } from '@/lib/attempts'
import { formatTimeLeft, secondsLeft } from '@/lib/countdown'
import { formatDate, formatMinutes, roCount } from '@/lib/format'

/** "Ai început deja testul: ai răspuns la 2 din 4 întrebări." - what the start button will take the student back to. */
function resumeLine(practice: boolean, answered: number, itemCount: number): string {
  const what = practice ? 'exersarea' : 'testul'
  return answered === 0
    ? `Ai început deja ${what}, încă fără răspunsuri.`
    : `Ai început deja ${what}: ai răspuns la ${answered} din ${roCount(itemCount, 'întrebare', 'întrebări')}.`
}

/**
 * Before "Începe": what the student is walking into - the title, how many questions and points, the clock and, for
 * homework, the deadline - and whether "Începe" resumes a test already started. Nothing is created until then.
 */
export function QuizIntro({
  practice,
  preview,
  homeworkDue,
  error,
  starting,
  onStart,
}: {
  practice: boolean
  preview: QuizPreview | null
  homeworkDue: string | null
  error: string | null
  starting: boolean
  onStart: () => void
}) {
  const limitMinutes = preview?.timeLimitMinutes ?? null
  // A practice is never limited; a link to a test with no attempt left says so instead of offering to start.
  const blocked = !practice ? preview?.blockedBy ?? null : null
  // "Începe" resumes what the student left: say so, and that the clock of a timed test did not wait for them.
  const open = (practice ? preview?.openPractice : preview?.openTest) ?? null
  const openSecondsLeft = open?.deadlineAt ? secondsLeft(open.deadlineAt, open.serverNow, 0, 0) : null
  const photoItems = preview?.photoItemCount ?? 0
  // The minutes already include the student's extra time (CES): say it, so a 180 on a 120-minute simulation is no surprise.
  const extraTime = (preview?.extraTimePercent ?? 0) > 0
  return (
    <div className="min-h-screen bg-muted p-4">
      <div className="mx-auto max-w-xl space-y-4 pt-12">
        <Card>
          <CardContent className="space-y-4 py-6">
            <div className="space-y-1 text-center">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {practice ? 'Exersare' : 'Test'}
              </p>
              <h1 className="text-xl font-semibold">
                {preview?.title ?? (practice ? 'Gata de exersat?' : 'Ești gata să începi?')}
              </h1>
              {preview?.description && <p className="text-sm text-muted-foreground">{preview.description}</p>}
            </div>
            {preview && (
              <p data-testid="quiz-facts" className="text-center text-sm font-medium">
                {roCount(preview.itemCount, 'întrebare', 'întrebări')} · {roCount(preview.maxScore, 'punct', 'puncte')}
                {!practice && ` · ${limitMinutes !== null ? `⏱ ${formatMinutes(limitMinutes)}` : 'Fără limită de timp'}`}
              </p>
            )}
            {/* What the student must know before the clock starts, most important first, in text that reads left to right. */}
            <div data-testid="quiz-notes" className="space-y-3 text-left">
              {blocked && <p data-testid="quiz-blocked" className="text-sm font-medium">{RETAKE_BLOCK_TEXT[blocked]}</p>}
              {open && preview && (
                <p data-testid="quiz-resume" className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium">
                  {resumeLine(practice, open.answered, preview.itemCount)}
                </p>
              )}
              {!practice && limitMinutes !== null && (
                <p className="text-sm font-medium" data-testid="quiz-limit-note">
                  {openSecondsLeft !== null ? (
                    <>
                      ⏱ Cronometrul a pornit când ai început testul și nu se oprește dacă închizi pagina: mai ai{' '}
                      {formatTimeLeft(openSecondsLeft)}.
                    </>
                  ) : (
                    <>
                      ⏱ Testul are limită de timp: {formatMinutes(limitMinutes)}
                      {extraTime && ', cu timpul tău suplimentar'}. Cronometrul pornește când apeși „Începe
                      testul” și nu se oprește dacă închizi pagina.
                    </>
                  )}
                </p>
              )}
              {photoItems > 0 && (
                <p className="text-sm font-medium" data-testid="quiz-photo-note">
                  📷 Pregătește foi și telefonul: la {photoItems === 1 ? 'o problemă' : roCount(photoItems, 'problemă', 'probleme')}{' '}
                  scrii rezolvarea pe hârtie și o fotografiezi.
                </p>
              )}
              {preview && !practice && !blocked && (
                <p data-testid="quiz-attempt-rule" className="text-sm font-medium">
                  {attemptRule(preview.maxAttempts, preview.attemptsUsed)}
                </p>
              )}
              {homeworkDue && (
                <p data-testid="quiz-homework-due" className="text-sm">
                  Temă — termen: {formatDate(homeworkDue)} ({dueCountdown(homeworkDue, Date.now())})
                </p>
              )}
              {practice && (
                <p className="text-sm font-medium" data-testid="quiz-practice-note">
                  Exersare: vezi imediat dacă ai răspuns corect și cum se rezolvă. Nu se acordă notă, nu există
                  cronometru și nu afectează progresul — poți relua cât vrei.
                </p>
              )}
              <p className="text-sm text-muted-foreground" data-testid="quiz-autosave-note">
                Răspunsurile se salvează automat pe măsură ce lucrezi. Dacă închizi pagina, poți continua
                de unde ai rămas din „Testele mele”. Dacă pică internetul, alegerile rămân pe dispozitiv și se trimit
                singure când revine{!practice && limitMinutes !== null ? ' — dar după ce expiră timpul nu mai pot fi primite' : ''}.
              </p>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-center gap-2">
              <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>Înapoi</Link>
              {!blocked && (
                <Button onClick={onStart} disabled={starting} data-testid="quiz-start">
                  {starting ? 'Se pregătește...'
                    : open ? (practice ? 'Continuă exersarea' : 'Continuă testul')
                      : practice ? 'Începe exersarea' : 'Începe testul'}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
