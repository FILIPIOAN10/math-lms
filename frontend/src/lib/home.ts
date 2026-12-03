import { type AssignmentSummary, type EnChapterMastery, type MyAttemptDto, type ProgressPointDto, type StudentAssignment } from '@/lib/api'
import { masteryLevel } from '@/lib/mastery'

const DAY = 86_400_000

/** Homework still to hand in. The server already orders it (not done first, soonest first), so the order is kept. */
export function todoAssignments(list: StudentAssignment[]): StudentAssignment[] {
  return list.filter((a) => a.state === 'NOT_STARTED' || a.state === 'IN_PROGRESS')
}

/** The most recently handed-in graded test, or null before the first grade. */
export function latestGrade(points: ProgressPointDto[]): ProgressPointDto | null {
  return points.reduce<ProgressPointDto | null>(
    (latest, p) => (latest === null || Date.parse(p.submittedAt) > Date.parse(latest.submittedAt) ? p : latest),
    null,
  )
}

/**
 * The deadlines a teacher should look at, soonest first: every open assignment, plus those overdue for at most
 * `recentDays` that some students still have not handed in. Older overdue ones are old news, and an overdue one
 * everybody handed in needs nothing.
 */
export function upcomingDeadlines(
  list: AssignmentSummary[],
  nowMs: number,
  limit = 5,
  recentDays = 7,
): AssignmentSummary[] {
  return list
    .filter((a) => {
      if (!a.overdue) return true
      return a.done < a.enrolled && nowMs - Date.parse(a.dueAt) <= recentDays * DAY
    })
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
    .slice(0, limit)
}

/** One step of a first run (T7 for teachers, A1 for students and parents): what to do, where, whether it is done. */
export interface FirstRunStep {
  key: string
  label: string
  hint: string
  to: string
  done: boolean
}

/**
 * The four steps from an empty app to the first homework, each ticked off by the data itself (nothing is stored):
 * a class exists, a student has joined, a quiz exists, a homework was given.
 */
export function firstRunSteps(counts: { classes: number; students: number; quizzes: number; assignments: number }): FirstRunStep[] {
  return [
    { key: 'class', label: 'Creează o clasă', hint: 'Clase → Adaugă clasă', to: '/admin/content', done: counts.classes > 0 },
    {
      key: 'students', label: 'Invită elevii', hint: 'Clase → Invită elevi pe rândul clasei, apoi trimite-le linkul',
      to: '/admin/content', done: counts.students > 0,
    },
    {
      key: 'quiz', label: 'Creează un test', hint: 'Teste → Adaugă test (sau, dintr-un capitol, Creează test din capitol)',
      to: '/admin/quizzes', done: counts.quizzes > 0,
    },
    {
      key: 'homework', label: 'Dă-l ca temă', hint: 'Teste → Publică, alege clasa și termenul',
      to: '/admin/quizzes', done: counts.assignments > 0,
    },
  ]
}

/**
 * A new student's first run, each step ticked off by their own data: a test handed in, a review answered, a daily
 * goal picked, an EN target picked.
 */
export function studentFirstRunSteps(d: { handedIn: boolean; reviewed: boolean; dailyGoalSet: boolean; enGoalSet: boolean }): FirstRunStep[] {
  return [
    { key: 'test', label: 'Fă primul test', hint: 'Testele mele → o temă sau un test de exersare', to: '/quizzes', done: d.handedIn },
    {
      key: 'review', label: 'Fă o recapitulare', hint: 'Câteva întrebări pe zi din ce ai greșit, ca să nu uiți',
      to: '/review', done: d.reviewed,
    },
    { key: 'goal', label: 'Alege-ți obiectivul zilnic', hint: 'Progresul meu → Obiectivul zilnic', to: '/progress', done: d.dailyGoalSet },
    { key: 'en', label: 'Alege-ți ținta la EN', hint: 'Planul EN → nota pe care o vrei', to: '/plan', done: d.enGoalSet },
  ]
}

/**
 * A new parent's first run: the account linked to a child, the child's first grade (seen on the child page), the
 * first Monday summary. Without a child every step stays on Acasă, which says how to get linked.
 */
export function parentFirstRunSteps(d: { firstChildId: number | null; gradeSeen: boolean; digestReady: boolean }): FirstRunStep[] {
  const child = d.firstChildId === null ? null : `/parent/children/${d.firstChildId}`
  return [
    { key: 'child', label: 'Leagă contul de copil', hint: 'Profesorul te leagă de copilul tău', to: '/', done: child !== null },
    { key: 'grade', label: 'Vezi prima notă', hint: 'Pagina copilului: teme, note și progres', to: child ?? '/', done: d.gradeSeen },
    {
      key: 'digest', label: 'Citește rezumatul săptămânii', hint: 'Vine lunea dimineața: ce a lucrat copilul',
      to: child ? `${child}/saptamana` : '/', done: d.digestReady,
    },
  ]
}

/** A child's last seven days for the parent: homework handed in, and how much of it after the deadline. */
export interface WeekSummary {
  handedIn: number
  late: number
}

/** Homework handed in during the seven days before `nowMs`, its date taken from the attempt that handed it in. */
export function weekSummary(homework: StudentAssignment[], attempts: MyAttemptDto[], nowMs: number): WeekSummary {
  const submittedAt = new Map(attempts.map((a) => [a.attemptId, a.submittedAt]))
  const thisWeek = homework.filter((h) => {
    if (h.state !== 'SUBMITTED' && h.state !== 'GRADED') return false
    const at = h.attemptId !== null ? submittedAt.get(h.attemptId) : null
    return at != null && nowMs - Date.parse(at) <= 7 * DAY
  })
  return { handedIn: thisWeek.length, late: thisWeek.filter((h) => h.late).length }
}

/** The EN chapter to revise first: the lowest of those under 50%, or null when none is weak (or none met yet). */
export function weakestChapter(rows: EnChapterMastery[]): EnChapterMastery | null {
  return rows
    .filter((r) => r.questions > 0 && masteryLevel(r.percent) === 'low')
    .reduce<EnChapterMastery | null>((low, r) => (low === null || (r.percent ?? 0) < (low.percent ?? 0) ? r : low), null)
}

/** "Bună dimineața" before 12:00, "Bună ziua" until 18:00, "Bună seara" after. */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours()
  return hour < 12 ? 'Bună dimineața' : hour < 18 ? 'Bună ziua' : 'Bună seara'
}
