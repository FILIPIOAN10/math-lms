import type { Badge, BadgeCode, DailyGoal } from '@/lib/api'
import { roCount } from '@/lib/format'

/** How full the day's ring is, 0-100. */
export function goalPercent(goal: DailyGoal): number {
  return goal.target <= 0 ? 0 : Math.min(100, Math.round((goal.done / goal.target) * 100))
}

/** "3 din 10 întrebări azi", "12 din 20 de minute azi". */
export function goalLine(goal: DailyGoal): string {
  const target = goal.kind === 'QUESTIONS' ? roCount(goal.target, 'întrebare', 'întrebări') : roCount(goal.target, 'minut', 'minute')
  return `${goal.done} din ${target} azi`
}

const GOAL_KEY = 'mathlms:daily-goal-celebrated'

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/**
 * "Obiectiv atins!" once a day: true the first time today the goal shows as reached, false after. `store` is
 * localStorage in the app (a Map in the tests); storage that cannot be used means no celebration.
 */
export function goalReachedFirstTimeToday(
  goal: DailyGoal,
  now: Date = new Date(),
  store: Pick<Map<string, string>, 'get' | 'set'> | null = browserStore(),
): boolean {
  if (!goal.reached || !store) return false
  try {
    if (store.get(GOAL_KEY) === dayKey(now)) return false
    store.set(GOAL_KEY, dayKey(now))
    return true
  } catch {
    return false
  }
}

function browserStore(): Pick<Map<string, string>, 'get' | 'set'> | null {
  try {
    const ls = window.localStorage
    return { get: (k) => ls.getItem(k) ?? undefined, set: (k, v) => { ls.setItem(k, v); return new Map() } }
  } catch {
    return null
  }
}

/** Every badge, in the shelf's order, with how to earn it. */
export const BADGES: { code: BadgeCode; title: string; how: string }[] = [
  { code: 'STREAK_7', title: 'Seria de 7 zile', how: '7 zile la rând cu recapitularea' },
  { code: 'STREAK_30', title: 'Seria de 30 de zile', how: '30 de zile la rând cu recapitularea' },
  { code: 'CHAPTER_MASTERED', title: 'Capitol stăpânit', how: 'un capitol EN la 80% sau peste' },
  { code: 'PERFECT_TEST', title: 'Test perfect', how: 'toate punctele la un test' },
  { code: 'FIRST_MOCK', title: 'Prima simulare', how: 'o simulare EN corectată' },
  { code: 'COMEBACK', title: 'Revenire', how: 'un test asemănător mai bun decât primul' },
  { code: 'GOAL_REACHED', title: 'Ținta atinsă', how: 'nota estimată ajunge la ținta ta la EN' },
]

export interface ShelfItem {
  code: BadgeCode
  title: string
  how: string
  /** 0 = not earned yet; a chapter badge can be earned once per chapter. */
  count: number
  details: string[]
}

/** The shelf: earned badges first (in the fixed order), then the ones still to earn. */
export function badgeShelf(earned: Badge[]): ShelfItem[] {
  const items = BADGES.map((b) => {
    const mine = earned.filter((e) => e.code === b.code)
    return { ...b, count: mine.length, details: mine.flatMap((e) => (e.detail ? [e.detail] : [])) }
  })
  return [...items.filter((i) => i.count > 0), ...items.filter((i) => i.count === 0)]
}

/** The home card about last week's summary: Monday and Tuesday only, while it is news. */
export function showDigestCard(now: Date = new Date()): boolean {
  return now.getDay() === 1 || now.getDay() === 2
}

const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie',
  'octombrie', 'noiembrie', 'decembrie']

/** "23 – 29 noiembrie", "30 noiembrie – 6 decembrie" (the dates are yyyy-mm-dd). */
export function digestWeekLabel(start: string, end: string): string {
  const [, sm, sd] = start.split('-').map(Number)
  const [, em, ed] = end.split('-').map(Number)
  return sm === em ? `${sd} – ${ed} ${MONTHS[em - 1]}` : `${sd} ${MONTHS[sm - 1]} – ${ed} ${MONTHS[em - 1]}`
}
