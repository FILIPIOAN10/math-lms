import { useEffect, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Award, CalendarCheck, Flame, Lock, Medal, Repeat, Sparkles, Target, Trophy, type LucideIcon } from 'lucide-react'
import { Confetti } from '@/components/Confetti'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { getClassLeaderboard, markBadgesSeen, setClassLeaderboard, setDailyGoal, type Badge, type BadgeCode, type DailyGoal, type DailyGoalKind, type Leaderboard } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { badgeShelf, goalLine, goalPercent, goalReachedFirstTimeToday } from '@/lib/gamification'
import { cn } from '@/lib/utils'

const ICONS: Record<BadgeCode, LucideIcon> = {
  STREAK_7: Flame,
  STREAK_30: Flame,
  CHAPTER_MASTERED: Medal,
  PERFECT_TEST: Trophy,
  FIRST_MOCK: CalendarCheck,
  COMEBACK: Repeat,
  GOAL_REACHED: Target,
}

/** Confetti only for whoever did not ask for less motion. */
function motionOk(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches === true
}

/** The day's goal as a ring: the share done, and the count in the middle. */
export function DailyGoalRing({ goal, size = 64, decorative = false }: {
  goal: DailyGoal
  size?: number
  /** The words next to it already say the count (a card that is a link): the ring is then hidden from a reader. */
  decorative?: boolean
}) {
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  const pct = goalPercent(goal)
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0"
         {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${goalLine(goal)}, ${pct}%` })}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={6} className="stroke-muted" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c - (c * pct) / 100}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className={cn('transition-[stroke-dashoffset] duration-700 ease-(--ease-out) motion-reduce:transition-none',
          goal.reached ? 'stroke-success' : 'stroke-primary')}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-foreground text-sm font-semibold">
        {goal.done}
      </text>
    </svg>
  )
}

/** The goal as a thin bar, for a page where the student is answering (Recapitulare). */
export function GoalProgressBar({ goal }: { goal: DailyGoal }) {
  return (
    <div data-testid="goal-bar" className="space-y-1">
      <Progress value={Math.min(goal.done, goal.target)} max={goal.target} label="Obiectivul zilnic" valueText={goalLine(goal)}
        tone={goal.reached ? 'success' : 'primary'} />
      <p className="text-xs text-muted-foreground">
        Obiectivul zilnic: {goalLine(goal)}{goal.reached && ' — atins ✓'}
      </p>
    </div>
  )
}

const PRESETS: { kind: DailyGoalKind; target: number; label: string }[] = [
  { kind: 'QUESTIONS', target: 5, label: '5 întrebări' },
  { kind: 'QUESTIONS', target: 10, label: '10 întrebări' },
  { kind: 'QUESTIONS', target: 20, label: '20 de întrebări' },
  { kind: 'MINUTES', target: 10, label: '10 minute' },
  { kind: 'MINUTES', target: 20, label: '20 de minute' },
  { kind: 'MINUTES', target: 30, label: '30 de minute' },
]

/**
 * B3: the student's own daily goal - the ring and today's count, or, before one is picked (or on "Schimbă"), the
 * choices. Reached for the first time today: "Obiectiv atins!" with a little confetti, once a day.
 */
export function DailyGoalCard({ goal, onChange }: { goal: DailyGoal | null; onChange: (goal: DailyGoal) => void }) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [celebrate] = useState(() => goal !== null && goalReachedFirstTimeToday(goal))

  async function pick(kind: DailyGoalKind, target: number) {
    setSaving(true)
    setError(null)
    try {
      onChange(await setDailyGoal(kind, target))
      setEditing(false)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (goal === null || editing) {
    return (
      <Card data-testid="daily-goal">
        <CardContent className="space-y-3 py-4">
          <div>
            <p className="font-medium">{goal ? 'Schimbă obiectivul zilnic' : 'Alege-ți obiectivul zilnic'}</p>
            <p className="text-sm text-muted-foreground">Cât vrei să lucrezi în fiecare zi. Îl poți schimba oricând.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button
                key={p.label}
                size="sm"
                variant={goal?.kind === p.kind && goal.target === p.target ? 'default' : 'outline'}
                disabled={saving}
                onClick={() => pick(p.kind, p.target)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {goal && <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Renunță</Button>}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card data-testid="daily-goal" className={cn(goal.reached && 'border-success/40')}>
      {celebrate && motionOk() && <Confetti />}
      <CardContent className="flex items-center gap-4 py-4">
        <DailyGoalRing goal={goal} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">Obiectivul zilnic</p>
          <p className="font-medium">{goal.reached ? 'Obiectiv atins!' : goalLine(goal)}</p>
          {goal.reached && <p className="text-sm text-muted-foreground">{goalLine(goal)}</p>}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Schimbă</Button>
      </CardContent>
    </Card>
  )
}

/**
 * The badge shelf: every badge, the earned ones in colour (a chapter badge with how many chapters), the others
 * greyed with how to earn them. `earnedOnly` = the parent's view, which shows only what the child earned.
 */
export function BadgeGrid({ badges, earnedOnly = false }: { badges: Badge[]; earnedOnly?: boolean }) {
  const shelf = badgeShelf(badges).filter((b) => !earnedOnly || b.count > 0)
  if (shelf.length === 0) {
    return <p className="text-sm text-muted-foreground">Nicio insignă încă.</p>
  }
  const earnedCount = shelf.filter((b) => b.count > 0).length
  return (
    <div className="space-y-3">
      {!earnedOnly && (
        <div className="flex items-center gap-3">
          <p data-testid="badge-count" className="shrink-0 text-sm">
            <span className="grade-number font-semibold">{earnedCount}</span> din {shelf.length} insigne câștigate
          </p>
          <Progress value={earnedCount} max={shelf.length} label="Insigne câștigate" tone="warning" className="flex-1" />
        </div>
      )}
      <ul data-testid="badge-grid" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shelf.map((b) => {
          const Icon = ICONS[b.code]
          const earned = b.count > 0
          return (
            <li
              key={b.code}
              data-earned={earned}
              // Not earned yet: a dashed outline, not faded text, so how to earn it stays easy to read.
              className={cn('flex items-start gap-2.5 rounded-xl border p-3 text-sm',
                earned ? 'border-warning/40 bg-warning/5' : 'border-dashed')}
            >
              <span
                aria-hidden="true"
                className={cn('relative flex size-9 shrink-0 items-center justify-center rounded-full',
                  earned ? 'bg-warning/20 text-warning-foreground' : 'bg-muted text-muted-foreground')}
              >
                <Icon className="size-4.5" />
                {!earned && (
                  <Lock className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full bg-card p-0.5 text-muted-foreground" />
                )}
              </span>
              <span className="min-w-0">
                <span className={cn('block font-medium', !earned && 'text-muted-foreground')}>
                  {b.title}
                  {b.count > 1 && <span className="grade-number ml-1 text-warning-foreground">×{b.count}</span>}
                  <span className="sr-only">{earned ? ' (câștigată)' : ' (încă nu)'}</span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  {earned ? (b.details.length > 0 ? b.details.join(', ') : 'Câștigată') : b.how}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * The student's weekly leaderboard for their class: their own row stands out and says "tu", the top three get a
 * coloured place, and the counts line up.
 */
export function LeaderboardCard({ board }: { board: Leaderboard }) {
  return (
    <Card data-testid="leaderboard">
      <CardContent className="space-y-2 py-3">
        <p className="text-xs text-muted-foreground">Întrebări răspunse de luni. Ceilalți colegi nu au nume aici.</p>
        <ol className="space-y-0.5">
          {board.rows.map((r) => (
            <li
              key={`${r.rank}-${r.name}`}
              aria-current={r.me || undefined}
              className={cn('flex min-h-10 items-center gap-3 rounded-lg px-2 text-sm',
                r.me && 'bg-primary/8 font-semibold text-primary ring-1 ring-primary/20')}
            >
              <span
                className={cn('flex size-7 shrink-0 tabular-nums items-center justify-center rounded-full text-xs font-semibold',
                  r.rank <= 3 ? 'bg-warning/20 text-warning-foreground' : 'text-muted-foreground')}
              >
                {r.rank}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {r.name}
                {r.me && <span className="ml-1.5 text-xs font-medium">(tu)</span>}
              </span>
              <span className="grade-number shrink-0">
                {r.questions} <span className="text-xs font-normal text-muted-foreground">întrebări</span>
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

/**
 * The badges earned since the student last looked: one card with confetti, then they count as seen (the server is told
 * once, when the card shows). Nothing new = nothing shown.
 */
export function NewBadges({ badges }: { badges: Badge[] }) {
  const fresh = badges.filter((b) => !b.seen)
  const [shown] = useState(fresh)

  useEffect(() => {
    if (shown.length > 0) markBadgesSeen().catch(() => undefined)
  }, [shown])

  if (shown.length === 0) return null
  return (
    <Card data-testid="new-badges" className="border-primary/30 bg-primary/5">
      {motionOk() && <Confetti />}
      <CardContent className="flex items-center gap-3 py-4">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          {shown.length === 1 ? <Award className="size-5" /> : <Sparkles className="size-5" />}
        </span>
        <div className="min-w-0">
          <p className="font-semibold">
            {shown.length === 1 ? `Insignă nouă: ${shown[0].title}` : `${shown.length} insigne noi`}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {shown.length === 1
              ? (shown[0].detail ?? `Câștigată ${formatDate(shown[0].earnedAt)}`)
              : shown.map((b) => b.title).join(' · ')}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * The teacher's switch for one class's weekly leaderboard (off by default). On, the students see their place among
 * the class by questions answered this week, the others without names.
 */
export function LeaderboardSwitch({ classId }: { classId: number }) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    setEnabled(null)
    setFailed(false)
    getClassLeaderboard(classId).then((on) => !cancelled && setEnabled(on)).catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [classId, attempt])

  if (failed) return <LoadFailed message="Setarea clasamentului nu s-a încărcat." onRetry={() => setAttempt((n) => n + 1)} />
  if (enabled === null) return null
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4"
        checked={enabled}
        disabled={saving}
        data-testid="leaderboard-switch"
        onChange={(e) => {
          const on = e.target.checked
          setError(null)
          setEnabled(on)
          setSaving(true)
          setClassLeaderboard(classId, on).then(setEnabled).catch((err) => {
            setEnabled(!on)
            setError(errorMessage(err))
          }).finally(() => setSaving(false))
        }}
      />
      <span>
        <span className="font-medium">Clasament săptămânal pentru elevi</span>
        <span className="block text-muted-foreground">Fiecare își vede locul; colegii apar fără nume.</span>
        {error && <span role="alert" className="block text-destructive">{error}</span>}
      </span>
    </label>
  )
}
