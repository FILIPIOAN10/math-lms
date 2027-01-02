import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { EnGoalChart } from '@/components/EnGoalChart'
import { type StudyPlan, type StudyPlanItem, type StudyPlanWeek } from '@/lib/api'
import { formatGrade } from '@/lib/enPrediction'
import {
  chapterGroups,
  farFromTarget,
  goalLine,
  itemLink,
  itemText,
  modeText,
  nextStep,
  reviewDoneToday,
  todayActions,
  weekDates,
  weekTitle,
  type ReviewStatus,
} from '@/lib/studyPlan'
import { cn } from '@/lib/utils'

/** Beyond this many weeks the rest wait behind a button: a June exam seen from December is 28 weeks. */
const WEEKS_SHOWN = 4

/**
 * „Planul până la EN" as everyone sees it: where the student stands (and whether they are behind), what kind of plan
 * it is, the estimate day by day against the target, and the weeks up to the exam, the steps done lately ticked. The
 * student's own view ({@code own}) adds today's block - the next step, then the review while it has questions left
 * ({@code review}) - and makes every step a link; the parent's and the teacher's only read it.
 */
export function StudyPlanView({ plan, own, review }: { plan: StudyPlan; own: boolean; review?: ReviewStatus }) {
  const [allWeeks, setAllWeeks] = useState(false)
  // Far from it, the student's own lines name only the target; the estimate stays in the chart below.
  const far = own && farFromTarget(plan.grade, plan.target)
  const line = goalLine(far ? null : plan.grade, plan.target, plan.daysLeft)
  const pinned = new Set(plan.pins.map((p) => p.chapterId))
  const weeks = allWeeks ? plan.weeks : plan.weeks.slice(0, WEEKS_SHOWN)
  const next = own ? nextStep(plan) : null
  const today = todayActions(plan, review)
  const hasChapterSteps = plan.weeks.some((w) => w.items.some((i) => i.chapterId !== null))

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-2 py-4">
          {line && <p data-testid="study-plan-goal-line" className="text-lg font-semibold">{line}</p>}
          {plan.behind && plan.expectedToday !== null && (
            <p data-testid="study-plan-behind" className="rounded-md bg-warning/15 px-3 py-2 text-sm text-warning-foreground">
              {own
                ? `Ești puțin în urmă față de ritmul spre țintă${far ? '' : `: azi ar fi bine să fii pe la ~${formatGrade(plan.expectedToday)}`}. Un capitol în plus săptămâna asta te aduce înapoi.`
                : `În urmă față de ritmul spre țintă: azi ar trebui să fie pe la ~${formatGrade(plan.expectedToday)}.`}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{modeText(plan, own)}</p>
        </CardContent>
      </Card>

      {own && plan.weeks.length > 0 && (
        <HomeSection title="Azi">
          <Card data-testid="study-plan-today">
            <CardContent className="space-y-3 py-4">
              {today.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {today.map((a) => (
                    <Link key={a.to + a.label} to={a.to} className={buttonVariants({ variant: a.primary ? 'default' : 'outline' })}>
                      {a.label}
                    </Link>
                  ))}
                </div>
              )}
              {reviewDoneToday(review) && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Check aria-hidden="true" className="size-4 text-success" /> Recapitularea de azi e gata.
                </p>
              )}
              {next === null && hasChapterSteps && (
                <p data-testid="study-plan-all-done" className="text-sm text-muted-foreground">
                  Ai făcut toți pașii planului pentru acum. Bravo! Capitolele revin în plan peste o săptămână, dacă mai e
                  ceva de câștigat la ele.
                </p>
              )}
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {plan.history.length > 0 && (
        <HomeSection title="Nota estimată, zi de zi">
          <Card>
            <CardContent className="py-4">
              <EnGoalChart history={plan.history} target={plan.target} />
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {plan.weeks.length > 0 && (
        <HomeSection title="Săptămânile până la EN">
          <div className="space-y-3">
            {weeks.map((week) => (
              <WeekCard key={week.number} week={week} own={own} practiceQuestions={plan.practiceQuestions}
                        pinned={pinned} next={next} />
            ))}
            {plan.weeks.length > WEEKS_SHOWN && (
              <Button variant="ghost" size="sm" onClick={() => setAllWeeks((v) => !v)}>
                {allWeeks ? 'Arată mai puține' : `Arată toate cele ${plan.weeks.length} săptămâni`}
              </Button>
            )}
          </div>
        </HomeSection>
      )}
    </div>
  )
}

function WeekCard({ week, own, practiceQuestions, pinned, next }: {
  week: StudyPlanWeek
  own: boolean
  practiceQuestions: number
  pinned: Set<number>
  next: StudyPlanItem | null
}) {
  const onlyReview = !week.finalWeek && week.items.every((i) => i.type === 'REVIEW')
  return (
    <Card data-testid="study-plan-week">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-medium">
            {weekTitle(week)} <span className="text-sm font-normal text-muted-foreground">· {weekDates(week)}</span>
          </h3>
          {week.finalWeek && <Badge variant="secondary">Simulări</Badge>}
        </div>
        {onlyReview && (
          <p className="text-sm text-muted-foreground">Niciun capitol nou: recapitularea zilnică ține ce ai lucrat.</p>
        )}
        {chapterGroups(week).map((group) => (
          <div key={group.chapterId ?? 'other'} className="space-y-1">
            {group.chapterId !== null && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">
                  <span className="font-semibold">{group.code}</span> {group.title}
                </p>
                {pinned.has(group.chapterId) && <Badge variant="outline">pus de profesor</Badge>}
              </div>
            )}
            <ul className="flex flex-wrap gap-2">
              {group.items.map((item, i) => (
                <li key={item.type + i}>
                  <StepChip item={item} text={itemText(item, practiceQuestions)} link={own && item.available !== false}
                            isNext={item === next} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/**
 * One step of a week: ticked when done lately, outlined when it is the next one, a link in the student's own view. A
 * practice with no grile yet is not a link: it says why, instead of opening an empty page.
 */
function StepChip({ item, text, link, isNext }: { item: StudyPlanItem; text: string; link: boolean; isNext: boolean }) {
  const waiting = item.available === false && !item.done
  const content = (
    <>
      {item.done && <Check aria-hidden="true" className="size-3.5 shrink-0 text-success" />}
      {text}
      {/* The space sits outside the hidden word, so a screen reader says "Citește lecția (făcut)". */}
      {item.done && <>{' '}<span className="sr-only">(făcut)</span></>}
      {waiting && <span className="text-xs">· fără grile încă</span>}
    </>
  )
  const style = cn(
    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm',
    item.done && 'border-success/40 bg-success-soft',
    isNext && 'border-primary ring-1 ring-primary/40',
    waiting && 'border-dashed text-muted-foreground',
  )
  return link ? (
    <Link to={itemLink(item)} aria-current={isNext ? 'step' : undefined} className={cn(style, 'hover:bg-muted')}>
      {content}
    </Link>
  ) : (
    <span className={style}>{content}</span>
  )
}
