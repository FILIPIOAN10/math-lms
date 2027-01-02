import {
  markStudyPlanStep,
  type ReviewToday,
  type StudyPlan,
  type StudyPlanItem,
  type StudyPlanStep,
  type StudyPlanWeek,
} from '@/lib/api'
import { withReturn } from '@/lib/enChapters'
import { formatGrade } from '@/lib/enPrediction'
import { roCount } from '@/lib/format'

/** „Planul până la EN": how the plan is written - the target, the steps, their links, the weeks. */

/** The plan's page: a step opened from it (or from the home page's plan step) brings the student back here. */
export const PLAN_PATH = '/plan'

/** The chapter's practice page as the mini test: `/capitole/3/exersare?pas=mini-test`. */
export const STEP_PARAM = 'pas'
export const MINI_TEST_STEP = 'mini-test'

export function isMiniTest(search: URLSearchParams): boolean {
  return search.get(STEP_PARAM) === MINI_TEST_STEP
}

/** Grile in one round of the practice page (ChapterPracticeService.SIZE on the server). */
export const PRACTICE_ROUND_SIZE = 5

/** The plan's practice step is two rounds of the practice page (10 questions, five a round). */
const PRACTICE_ROUNDS = 2

/**
 * Rounds the plan's practice step asks of a chapter with `available` grile: two, or one when they all fit in a round -
 * a second round would only bring the same questions again. The server ticks the step by the same rule, on the answers
 * it checked (PracticeEvidence).
 */
export function practiceRounds(available: number): number {
  return available > PRACTICE_ROUND_SIZE ? PRACTICE_ROUNDS : 1
}

/** A mini test is passed with at least 4 in 5 right: 4 of 5, 3 of 3, 2 of 2 (the server's PracticeEvidence too). */
export function miniTestPass(questions: number): number {
  return Math.ceil((questions * 4) / 5)
}

/**
 * Ticks a step before leaving for a page that shows it (the plan), waiting at most `ms` for the server: going on never
 * hangs on it, nor fails with it - an untold tick only means the plan shows the step once more.
 */
export function markStepBeforeLeaving(chapterId: number, step: StudyPlanStep, ms = 2000): Promise<void> {
  return Promise.race([
    markStudyPlanStep(chapterId, step).catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ])
}

/** The targets offered as buttons; any other grade from 1 to 10 can be typed. */
export const TARGET_CHOICES = [8, 8.5, 9, 9.5, 10]

/** "9,25" or "9.25" → 9.25; null for anything off the 1 - 10 scale or with more than two decimals. */
export function parseTarget(text: string): number | null {
  const clean = text.trim().replace(',', '.')
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(clean)) return null
  const value = Number(clean)
  return value >= 1 && value <= 10 ? value : null
}

/** "Acum ~7,40 → ținta 9,00 · mai ai 94 de zile"; null without a target. */
export function goalLine(grade: number | null, target: number | null, daysLeft: number | null): string | null {
  if (target === null) return null
  const where = grade === null ? 'Ținta ' + formatGrade(target) : `Acum ~${formatGrade(grade)} → ținta ${formatGrade(target)}`
  if (daysLeft === null || daysLeft < 0) return where
  return where + ' · ' + (daysLeft === 0 ? 'EN e azi' : 'mai ai ' + roCount(daysLeft, 'zi', 'zile'))
}

/** More than this many points under the target, the two numbers side by side only discourage. */
const FAR_POINTS = 3

/** Whether the student is so far from the target that their own pages lead with the next step, not with the estimate. */
export function farFromTarget(grade: number | null, target: number | null): boolean {
  return grade !== null && target !== null && target - grade > FAR_POINTS
}

/** What a step asks, in a few words. */
export function itemText(item: StudyPlanItem, practiceQuestions: number): string {
  switch (item.type) {
    case 'LESSON':
      return 'Citește lecția'
    case 'PRACTICE':
      return `Exersează ${practiceQuestions} întrebări`
    case 'MINI_TEST':
      return 'Mini-test: o rundă, cel puțin 4 din 5 corecte'
    case 'MOCK':
      return 'Rezolvă un test complet de EN'
    case 'REVIEW':
      return 'Recapitularea zilnică'
  }
}

/**
 * The page that does the step: the chapter's lesson, practice or mini test - each with the way back to the plan, so
 * "Înapoi la plan" is there however far the student goes - the tests, the daily review.
 */
export function itemLink(item: StudyPlanItem): string {
  switch (item.type) {
    case 'LESSON':
      return withReturn('/capitole/' + item.chapterId, PLAN_PATH)
    case 'PRACTICE':
      return withReturn('/capitole/' + item.chapterId + '/exersare', PLAN_PATH)
    case 'MINI_TEST':
      return withReturn(`/capitole/${item.chapterId}/exersare?${STEP_PARAM}=${MINI_TEST_STEP}`, PLAN_PATH)
    case 'MOCK':
      return '/quizzes'
    case 'REVIEW':
      return '/review'
  }
}

/** The step with its chapter, said on its own (today's block, the home page): "Exersează A3 · Procente". */
export function stepLabel(item: StudyPlanItem): string {
  const chapter = `${item.code} · ${item.title}`
  switch (item.type) {
    case 'LESSON':
      return 'Citește lecția ' + chapter
    case 'PRACTICE':
      return 'Exersează ' + chapter
    case 'MINI_TEST':
      return 'Mini-test ' + chapter
    case 'MOCK':
      return 'Rezolvă un test complet de EN'
    case 'REVIEW':
      return 'Recapitularea zilnică'
  }
}

/**
 * What to do next in the plan: the first chapter step not done yet that can be done (a practice with no grile waits),
 * week after week - a student ahead of the plan goes on to next week's chapter. With every chapter step done, a mock
 * paper of this week (the last weeks); else null: nothing left for now. The review has its own place in "Azi".
 */
export function nextStep(plan: StudyPlan): StudyPlanItem | null {
  for (const week of plan.weeks) {
    const step = week.items.find((i) => i.chapterId !== null && !i.done && i.available !== false)
    if (step) return step
  }
  return plan.weeks[0]?.items.find((i) => i.type === 'MOCK') ?? null
}

/** Week 1 starts today, so it is "the next seven days" rather than a calendar week. */
export function weekTitle(week: StudyPlanWeek): string {
  return week.number === 1 ? 'Următoarele 7 zile' : 'Săptămâna ' + week.number
}

const DAY_MONTH = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** "28 nov. – 4 dec." (the dates are days, read as UTC so no zone moves them). */
export function weekDates(week: StudyPlanWeek): string {
  const day = (iso: string) => DAY_MONTH.format(new Date(iso + 'T00:00:00Z'))
  return week.start === week.end ? day(week.start) : day(week.start) + ' – ' + day(week.end)
}

/** A week's steps by chapter, in order; the steps without a chapter (mock paper, review) last. */
export interface ChapterGroup {
  chapterId: number | null
  code: string | null
  title: string | null
  items: StudyPlanItem[]
}

export function chapterGroups(week: StudyPlanWeek): ChapterGroup[] {
  const groups: ChapterGroup[] = []
  const loose: StudyPlanItem[] = []
  for (const item of week.items) {
    if (item.chapterId === null) {
      loose.push(item)
      continue
    }
    const group = groups.find((g) => g.chapterId === item.chapterId)
    if (group) group.items.push(item)
    else groups.push({ chapterId: item.chapterId, code: item.code, title: item.title, items: [item] })
  }
  if (loose.length > 0) groups.push({ chapterId: null, code: null, title: null, items: loose })
  return groups
}

/** What "Azi" knows of today's review: null = not known (it could not be loaded), undefined = still loading. */
export type ReviewStatus = Pick<ReviewToday, 'remainingToday' | 'doneToday'> | null | undefined

export interface TodayAction {
  label: string
  to: string
  /** The one to do first: the main button. */
  primary: boolean
}

/**
 * „Azi", chosen by what is done: the plan's next step, then the daily review while it has questions left today. A
 * review done for today is not offered again; one that could not be read is offered as before. The step comes first
 * and stays there, so the buttons do not swap places when the review answers.
 */
export function todayActions(plan: StudyPlan, review: ReviewStatus): TodayAction[] {
  const actions: { label: string; to: string }[] = []
  const step = nextStep(plan)
  if (step) actions.push({ label: stepLabel(step), to: itemLink(step) })
  if (review === null) {
    actions.push({ label: 'Recapitularea zilnică', to: '/review' })
  } else if (review !== undefined && review.remainingToday > 0) {
    actions.push({
      label: 'Recapitularea zilnică · ' + roCount(review.remainingToday, 'întrebare', 'întrebări'),
      to: '/review',
    })
  }
  return actions.map((a, i) => ({ ...a, primary: i === 0 }))
}

/** Today's review is done: answered today with nothing left. */
export function reviewDoneToday(review: ReviewStatus): boolean {
  return review != null && review.remainingToday === 0 && review.doneToday > 0
}

/** What kind of plan this is, said to the student ({@code own}) or about them (parent, teacher). */
export function modeText(plan: StudyPlan, own: boolean): string {
  switch (plan.mode) {
    case 'NO_EXAM_DATE':
      return own
        ? 'Profesorul nu a stabilit încă data EN. Planul apare după ce o stabilește.'
        : 'Data EN nu e stabilită încă, deci nu există plan.'
    case 'EXAM_OVER':
      return 'Data EN a trecut: nu mai e nimic de planificat.'
    case 'NO_TARGET':
      return own ? 'Alege nota pe care o vrei la EN și îți fac planul pe săptămâni.' : 'Elevul nu și-a ales încă o țintă.'
    case 'NEEDS_ANSWERS': {
      const left = roCount(Math.max(0, plan.answersNeeded - plan.answers), 'răspuns', 'răspunsuri')
      return own
        ? `Mai rezolvă ${left} și apar nota estimată și planul pe săptămâni. Până atunci, începe cu acestea:`
        : `Mai are ${left} până la nota estimată; până atunci, planul are doar săptămâna aceasta.`
    }
    case 'FINAL':
      return 'Ultimele trei săptămâni: simulări complete și recapitularea zilnică.'
    case 'MAINTENANCE':
      return own
        ? 'Ești la țintă. Ca să rămâi acolo: câte un capitol pe săptămână, cel mai slab.'
        : 'Elevul e la țintă: câte un capitol pe săptămână, cel mai slab, ca să rămână acolo.'
    case 'CATCH_UP':
      return own
        ? 'Capitolele care te duc cel mai repede la țintă, în ordine. Ultimele trei săptămâni sunt simulări.'
        : 'Capitolele care îl duc cel mai repede la țintă, în ordine. Ultimele trei săptămâni sunt simulări.'
  }
}
