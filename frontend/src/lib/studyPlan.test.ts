import { describe, expect, it } from 'vitest'
import { type StudyPlan, type StudyPlanItem, type StudyPlanWeek } from '@/lib/api'
import {
  chapterGroups,
  farFromTarget,
  goalLine,
  isMiniTest,
  itemLink,
  itemText,
  miniTestPass,
  modeText,
  nextStep,
  parseTarget,
  practiceRounds,
  reviewDoneToday,
  stepLabel,
  TARGET_CHOICES,
  todayActions,
  weekTitle,
} from '@/lib/studyPlan'

const item = (
  type: StudyPlanItem['type'],
  chapterId: number | null = null,
  over: Partial<StudyPlanItem> = {},
): StudyPlanItem => ({
  type,
  chapterId,
  code: chapterId === null ? null : 'A' + chapterId,
  title: chapterId === null ? null : 'Capitol ' + chapterId,
  done: false,
  available: true,
  ...over,
})

const done = (type: StudyPlanItem['type'], chapterId: number) => item(type, chapterId, { done: true })

const week = (number: number, items: StudyPlanItem[], finalWeek = false): StudyPlanWeek => ({
  number,
  start: '2026-11-28',
  end: '2026-12-04',
  finalWeek,
  items,
})

const plan = (over: Partial<StudyPlan> = {}): StudyPlan => ({
  examDate: '2027-03-02',
  daysLeft: 94,
  target: 9,
  grade: 7.4,
  low: 7.1,
  high: 7.7,
  answers: 60,
  answersNeeded: 20,
  mode: 'CATCH_UP',
  behind: false,
  expectedToday: null,
  weeks: [],
  history: [],
  pins: [],
  practiceQuestions: 10,
  ...over,
})

describe('studyPlan', () => {
  it('offers the usual targets from 8 to 10', () => {
    expect(TARGET_CHOICES).toEqual([8, 8.5, 9, 9.5, 10])
  })

  it('reads a target typed the Romanian way, from 1 to 10 with at most two decimals', () => {
    expect(parseTarget('9,25')).toBe(9.25)
    expect(parseTarget(' 8.5 ')).toBe(8.5)
    expect(parseTarget('10')).toBe(10)
    expect(parseTarget('10,5')).toBeNull()
    expect(parseTarget('0,9')).toBeNull()
    expect(parseTarget('9,255')).toBeNull()
    expect(parseTarget('nouă')).toBeNull()
    expect(parseTarget('')).toBeNull()
  })

  it('says where the student is, where they aim and how long is left in one line', () => {
    expect(goalLine(7.4, 9, 94)).toBe('Acum ~7,40 → ținta 9,00 · mai ai 94 de zile')
    expect(goalLine(7.4, 9, 1)).toBe('Acum ~7,40 → ținta 9,00 · mai ai 1 zi')
    expect(goalLine(7.4, 9, 0)).toBe('Acum ~7,40 → ținta 9,00 · EN e azi')
    expect(goalLine(null, 9.5, 12)).toBe('Ținta 9,50 · mai ai 12 zile')
    expect(goalLine(7.4, 9, null)).toBe('Acum ~7,40 → ținta 9,00')
    expect(goalLine(7.4, null, 94)).toBeNull()
  })

  it('names each step and opens the page that does it, with the way back to the plan', () => {
    expect(itemText(item('LESSON', 3), 10)).toBe('Citește lecția')
    expect(itemLink(item('LESSON', 3))).toBe('/capitole/3?test=%2Fplan')
    expect(itemText(item('PRACTICE', 3), 10)).toBe('Exersează 10 întrebări')
    expect(itemLink(item('PRACTICE', 3))).toBe('/capitole/3/exersare?test=%2Fplan')
    expect(itemText(item('MINI_TEST', 3), 10)).toBe('Mini-test: o rundă, cel puțin 4 din 5 corecte')
    expect(itemLink(item('MINI_TEST', 3))).toBe('/capitole/3/exersare?pas=mini-test&test=%2Fplan')
    expect(itemText(item('MOCK'), 10)).toBe('Rezolvă un test complet de EN')
    expect(itemLink(item('MOCK'))).toBe('/quizzes')
    expect(itemText(item('REVIEW'), 10)).toBe('Recapitularea zilnică')
    expect(itemLink(item('REVIEW'))).toBe('/review')
  })

  it('calls the first week the next seven days', () => {
    expect(weekTitle(week(1, []))).toBe('Următoarele 7 zile')
    expect(weekTitle(week(3, []))).toBe('Săptămâna 3')
  })

  it('groups a week by chapter, the steps without a chapter last', () => {
    const groups = chapterGroups(week(1, [item('LESSON', 3), item('PRACTICE', 3), item('PRACTICE', 5), item('REVIEW')]))

    expect(groups.map((g) => g.chapterId)).toEqual([3, 5, null])
    expect(groups[0].items.map((i) => i.type)).toEqual(['LESSON', 'PRACTICE'])
    expect(groups[0].code).toBe('A3')
  })

  it('says a step with its chapter, for today\'s block and the home page', () => {
    expect(stepLabel(item('LESSON', 3))).toBe('Citește lecția A3 · Capitol 3')
    expect(stepLabel(item('PRACTICE', 3))).toBe('Exersează A3 · Capitol 3')
    expect(stepLabel(item('MINI_TEST', 3))).toBe('Mini-test A3 · Capitol 3')
    expect(stepLabel(item('MOCK'))).toBe('Rezolvă un test complet de EN')
  })

  it('takes as the next step the first one not done yet, week after week', () => {
    const chapter3 = [item('LESSON', 3), item('PRACTICE', 3), item('MINI_TEST', 3)]
    expect(nextStep(plan({ weeks: [week(1, chapter3)] }))).toBe(chapter3[0])

    const read = [done('LESSON', 3), item('PRACTICE', 3), item('MINI_TEST', 3)]
    expect(nextStep(plan({ weeks: [week(1, read)] }))).toBe(read[1])

    // Ahead of the plan: this week's chapter is done, so next week's comes now.
    const next = item('PRACTICE', 5)
    expect(nextStep(plan({ weeks: [
      week(1, [done('LESSON', 3), done('PRACTICE', 3), done('MINI_TEST', 3), item('REVIEW')]),
      week(2, [next, item('MINI_TEST', 5)]),
    ] }))).toBe(next)
  })

  it('skips a practice with no grile yet instead of sending the student to an empty page', () => {
    const lesson = item('LESSON', 7)
    const p = plan({ weeks: [week(1, [
      done('LESSON', 3), item('PRACTICE', 3, { available: false }), item('MINI_TEST', 3, { available: false }), lesson,
    ])] })

    expect(nextStep(p)).toBe(lesson)
  })

  it('offers a mock paper in the last weeks, and nothing when every step is done', () => {
    const mock = item('MOCK')
    expect(nextStep(plan({ mode: 'FINAL', weeks: [week(1, [mock, item('REVIEW')], true)] }))).toBe(mock)
    expect(nextStep(plan({ weeks: [week(1, [done('LESSON', 3), done('PRACTICE', 3), item('REVIEW')])] }))).toBeNull()
  })

  it("puts the next step first in today's block, then the review while it has questions left", () => {
    const p = plan({ weeks: [week(1, [done('LESSON', 3), item('PRACTICE', 3), item('MINI_TEST', 3), item('PRACTICE', 5)])] })
    const step = { label: 'Exersează A3 · Capitol 3', to: '/capitole/3/exersare?test=%2Fplan' }

    expect(todayActions(p, { remainingToday: 4, doneToday: 0 })).toEqual([
      { ...step, primary: true },
      { label: 'Recapitularea zilnică · 4 întrebări', to: '/review', primary: false },
    ])
    // Done for today: not offered again.
    expect(todayActions(p, { remainingToday: 0, doneToday: 6 })).toEqual([{ ...step, primary: true }])
    // Not known (it could not be read): offered as before; still loading: not yet.
    expect(todayActions(p, null)).toEqual([
      { ...step, primary: true },
      { label: 'Recapitularea zilnică', to: '/review', primary: false },
    ])
    expect(todayActions(p, undefined)).toEqual([{ ...step, primary: true }])
  })

  it("makes the review the main button when the plan has nothing left for now", () => {
    const p = plan({ weeks: [week(1, [done('MINI_TEST', 3), item('REVIEW')])] })

    expect(todayActions(p, { remainingToday: 1, doneToday: 0 })).toEqual([
      { label: 'Recapitularea zilnică · 1 întrebare', to: '/review', primary: true },
    ])
  })

  it("puts a mock paper in today's block in the last weeks", () => {
    const p = plan({ mode: 'FINAL', weeks: [week(1, [item('MOCK'), item('REVIEW')], true)] })

    expect(todayActions(p, null)).toEqual([
      { label: 'Rezolvă un test complet de EN', to: '/quizzes', primary: true },
      { label: 'Recapitularea zilnică', to: '/review', primary: false },
    ])
  })

  it("knows today's review is done only once something was answered today", () => {
    expect(reviewDoneToday({ remainingToday: 0, doneToday: 3 })).toBe(true)
    expect(reviewDoneToday({ remainingToday: 0, doneToday: 0 })).toBe(false) // nothing was due
    expect(reviewDoneToday({ remainingToday: 2, doneToday: 3 })).toBe(false)
    expect(reviewDoneToday(null)).toBe(false)
    expect(reviewDoneToday(undefined)).toBe(false)
  })

  it('passes a mini test with at least 4 in 5 right, and reads its mode from the address', () => {
    expect(miniTestPass(5)).toBe(4)
    expect(miniTestPass(3)).toBe(3)
    expect(miniTestPass(2)).toBe(2)
    expect(miniTestPass(1)).toBe(1)
    expect(isMiniTest(new URLSearchParams('pas=mini-test&test=%2Fplan'))).toBe(true)
    expect(isMiniTest(new URLSearchParams('test=%2Fplan'))).toBe(false)
  })

  it('asks two rounds of practice, or one when all the grile of the chapter fit in it', () => {
    expect(practiceRounds(12)).toBe(2)
    expect(practiceRounds(6)).toBe(2)
    expect(practiceRounds(5)).toBe(1)
    expect(practiceRounds(1)).toBe(1)
  })

  it('explains each kind of plan, to the student and about the student', () => {
    expect(modeText(plan({ mode: 'NO_TARGET' }), true)).toContain('Alege nota')
    expect(modeText(plan({ mode: 'NO_TARGET' }), false)).toContain('nu și-a ales')
    expect(modeText(plan({ mode: 'NO_EXAM_DATE' }), true)).toContain('data EN')
    expect(modeText(plan({ mode: 'NEEDS_ANSWERS', answers: 12 }), true)).toContain('8 răspunsuri')
    expect(modeText(plan({ mode: 'FINAL' }), true)).toContain('simulări')
    expect(modeText(plan({ mode: 'MAINTENANCE' }), true)).toContain('Ești la țintă')
    expect(modeText(plan({ mode: 'CATCH_UP' }), true)).toContain('cel mai repede')
    expect(modeText(plan({ mode: 'EXAM_OVER' }), true)).toContain('a trecut')
  })
})

describe('farFromTarget', () => {
  it('only more than 3 points under a target that is known', () => {
    expect(farFromTarget(1.78, 9.5)).toBe(true)
    expect(farFromTarget(6, 9)).toBe(false)
    expect(farFromTarget(9.8, 6)).toBe(false)
    expect(farFromTarget(null, 9)).toBe(false)
    expect(farFromTarget(2, null)).toBe(false)
  })
})
