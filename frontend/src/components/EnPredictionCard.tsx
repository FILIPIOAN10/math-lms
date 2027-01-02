import { LoadFailed } from '@/components/LoadFailed'
import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Fold, HomeSection } from '@/components/home/HomeBits'
import { barPercent, formatRange } from '@/lib/enPrediction'
import { roCount } from '@/lib/format'
import { farFromTarget, goalLine, itemLink, nextStep, stepLabel } from '@/lib/studyPlan'
import { useEnGoal, useEnPrediction, useMyStudyPlan } from '@/lib/queries'

/**
 * „Ce notă iei la EN?": the estimated EN grade as a range on a 1 - 10 bar, and the chapters that would raise it most.
 * It loads its own data, so each page only says whose estimate to show: the student's own (no childId or
 * studentId; the chapters then link to their lessons and the empty state offers the daily review), a parent's child
 * (childId) or, for the teacher, any student (studentId). A failed load shows nothing.
 *
 * With a target („Ținta la EN"), a line says where the student is, where they aim and how long is left, and a tick
 * marks the target on the bar. The student's own card links to their plan (or asks them to pick a target); someone
 * else's links only where the page gives `planTo`. A target that cannot be read leaves the estimate as it was.
 *
 * A student far under their target (1,78 beside 9,50) reads what to do next instead, with the estimate a click away;
 * the parent and the teacher see it as it is.
 */
export function EnPredictionCard({ childId, studentId, planTo }: { childId?: number; studentId?: number; planTo?: string }) {
  const own = childId === undefined && studentId === undefined
  const planLink = own ? '/plan' : planTo
  // Whose estimate this is decides the key: a child's or a student's never shows under another (lib/queries).
  const predictionQ = useEnPrediction({ childId, studentId })
  const prediction = predictionQ.data
  // A target that cannot be read leaves the estimate as it was. The student's own is the home's entry.
  const goal = useEnGoal({ childId, studentId }).data
  const far = own && !!prediction?.available && farFromTarget(prediction.grade, goal?.target ?? null)
  const plan = useMyStudyPlan(far).data

  if (predictionQ.error !== null && !prediction) {
    return <LoadFailed message="Estimarea pentru EN nu s-a încărcat." onRetry={() => void predictionQ.refetch()} />
  }
  if (!prediction) return null

  const target = goal?.target ?? null
  const line = goal ? goalLine(prediction.available && !far ? prediction.grade : null, target, goal.daysLeft) : null
  const goalRow = (line || (own && goal)) && (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      {line ? (
        <p data-testid="en-goal-line" className="font-medium">{line}</p>
      ) : (
        <p className="text-muted-foreground">Ce notă vrei la EN?</p>
      )}
      {planLink && (target !== null || own) && (
        <Link to={planLink} className={buttonVariants({ size: 'sm', variant: target === null ? 'default' : 'outline' })}>
          {target === null ? 'Alege-ți ținta' : 'Vezi planul'}
        </Link>
      )}
    </div>
  )

  const note = (
    <p className="text-xs text-muted-foreground">
      Estimare din {roCount(prediction.answers, 'răspuns', 'răspunsuri')}. Nu e o notă oficială.
    </p>
  )
  const estimate = prediction.low !== null && prediction.high !== null && (
    <>
      <p data-testid="en-prediction-range" className="text-3xl font-semibold tabular-nums">
        {formatRange(prediction.low, prediction.high)}
      </p>
      <div
        role="img"
        aria-label={'Între ' + formatRange(prediction.low, prediction.high) + ', pe o scară de la 1 la 10'}
        className="relative h-2 rounded-full bg-muted"
      >
        <div
          className="absolute inset-y-0 rounded-full bg-primary"
          style={{
            left: barPercent(prediction.low) + '%',
            width: Math.max(2, barPercent(prediction.high) - barPercent(prediction.low)) + '%',
          }}
        />
        {target !== null && (
          <div
            data-testid="en-target-marker"
            aria-hidden="true"
            title={'Ținta'}
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
            style={{ left: barPercent(target) + '%' }}
          />
        )}
      </div>
      <div aria-hidden="true" className="flex justify-between text-xs text-muted-foreground">
        <span>1</span>
        <span>10</span>
      </div>
    </>
  )

  if (far) {
    const step = plan ? nextStep(plan) : null
    return (
      <HomeSection title="Spre ținta ta la EN">
        <Card data-testid="en-prediction">
          <CardContent className="space-y-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-56 space-y-1">
                <p data-testid="en-next-step" className="text-lg font-semibold">
                  {step ? `Pasul următor: ${stepLabel(step)}` : 'Urci pas cu pas, capitol după capitol.'}
                </p>
                <p data-testid="en-goal-line" className="text-sm text-muted-foreground">{line}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {step && <Link to={itemLink(step)} className={buttonVariants({ size: 'sm' })}>Continuă planul</Link>}
                <Link to="/plan" className={buttonVariants({ size: 'sm', variant: step ? 'outline' : 'default' })}>Vezi planul</Link>
              </div>
            </div>
            <Fold testId="en-estimate" title="Nota estimată acum" hint="crește cu fiecare capitol exersat">
              <div className="space-y-4">{estimate}{note}</div>
            </Fold>
          </CardContent>
        </Card>
      </HomeSection>
    )
  }

  return (
    <HomeSection title="Nota estimată la EN">
      <Card data-testid="en-prediction">
        <CardContent className="space-y-4 py-4">
          {!prediction.available || prediction.low === null || prediction.high === null ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-muted-foreground">
                  Mai rezolvă câteva întrebări:{' '}
                  {roCount(prediction.answersNeeded - prediction.answers, 'răspuns', 'răspunsuri')} și apare estimarea.
                </p>
                {own && (
                  <Link to="/review" className={buttonVariants({ size: 'sm' })}>
                    Începe recapitularea
                  </Link>
                )}
              </div>
              {goalRow}
            </>
          ) : (
            <>
              {estimate}
              {goalRow}
              {note}
            </>
          )}
        </CardContent>
      </Card>
    </HomeSection>
  )
}
