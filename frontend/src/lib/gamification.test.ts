import { describe, expect, it } from 'vitest'
import { badgeShelf, goalLine, goalPercent, goalReachedFirstTimeToday, digestWeekLabel, showDigestCard } from '@/lib/gamification'
import type { Badge, DailyGoal } from '@/lib/api'

const goal = (over: Partial<DailyGoal> = {}): DailyGoal => ({ kind: 'QUESTIONS', target: 10, done: 3, reached: false, ...over })
const badge = (code: Badge['code'], detail: string | null = null): Badge => ({
  code, title: code, detail, earnedAt: '2026-12-01T10:00:00Z', seen: true,
})

describe('goalPercent / goalLine', () => {
  it('fills up to 100% and says the count in words', () => {
    expect(goalPercent(goal())).toBe(30)
    expect(goalPercent(goal({ done: 25 }))).toBe(100)
    expect(goalLine(goal())).toBe('3 din 10 întrebări azi')
    expect(goalLine(goal({ kind: 'MINUTES', target: 20, done: 1 }))).toBe('1 din 20 de minute azi')
  })
})

describe('goalReachedFirstTimeToday', () => {
  it('is true once per day, only when the goal is reached', () => {
    const store = new Map<string, string>()
    const day = new Date('2026-12-03T10:00:00')
    expect(goalReachedFirstTimeToday(goal(), day, store)).toBe(false)
    expect(goalReachedFirstTimeToday(goal({ reached: true }), day, store)).toBe(true)
    expect(goalReachedFirstTimeToday(goal({ reached: true }), day, store)).toBe(false)
    expect(goalReachedFirstTimeToday(goal({ reached: true }), new Date('2026-12-04T10:00:00'), store)).toBe(true)
  })
})

describe('badgeShelf', () => {
  it('lists every badge once, the earned ones with how many times (chapters), the rest locked', () => {
    const shelf = badgeShelf([badge('CHAPTER_MASTERED', 'Fracții'), badge('CHAPTER_MASTERED', 'Ecuații'), badge('PERFECT_TEST')])
    expect(shelf).toHaveLength(7)
    const chapters = shelf.find((s) => s.code === 'CHAPTER_MASTERED')!
    expect(chapters.count).toBe(2)
    expect(chapters.details).toEqual(['Fracții', 'Ecuații'])
    expect(shelf.find((s) => s.code === 'STREAK_30')!.count).toBe(0)
    expect(shelf[0].count).toBeGreaterThan(0) // earned first
  })
})

describe('showDigestCard / digestWeekLabel', () => {
  it('shows the card on Monday and Tuesday only', () => {
    expect(showDigestCard(new Date('2026-12-07T09:00:00'))).toBe(true) // Monday
    expect(showDigestCard(new Date('2026-12-08T09:00:00'))).toBe(true)
    expect(showDigestCard(new Date('2026-12-09T09:00:00'))).toBe(false)
  })

  it('names the week by its days', () => {
    expect(digestWeekLabel('2026-11-23', '2026-11-29')).toBe('23 – 29 noiembrie')
    expect(digestWeekLabel('2026-11-30', '2026-12-06')).toBe('30 noiembrie – 6 decembrie')
  })
})
