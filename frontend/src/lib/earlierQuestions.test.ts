import { describe, expect, it } from 'vitest'
import type { EarlierQuestion } from '@/lib/api'
import { anotherQuestion, earlierNote, knewText } from '@/lib/earlierQuestions'

const question = (itemId: number, knew = 3, students = 8): EarlierQuestion => ({
  itemId, statement: `Întrebarea ${itemId}`, image: null, chapter: 'A1 · Fracții', metAt: '2026-11-12T10:00:00Z', knew, students,
})
const five = [1, 2, 3, 4, 5].map((id) => question(id))

describe('anotherQuestion', () => {
  it('is the next on the list that is not shown yet, going round', () => {
    expect(anotherQuestion(five, [1, 2, 3], 1)).toBe(4)
    expect(anotherQuestion(five, [4, 2, 3], 4)).toBe(5)
    expect(anotherQuestion(five, [5, 2, 3], 5)).toBe(1)
  })

  it('is nothing when every question is shown', () => {
    expect(anotherQuestion(five.slice(0, 2), [1, 2], 1)).toBeNull()
  })
})

describe('knewText', () => {
  it('counts the way Romanian does', () => {
    expect(knewText(question(1, 0, 2))).toBe('nu a știut-o nimeni')
    expect(knewText(question(1, 1, 8))).toBe('a știut-o 1 din 8')
    expect(knewText(question(1, 3, 8))).toBe('au știut-o 3 din 8')
  })
})

describe('earlierNote', () => {
  it('says what the homework asks again, or nothing', () => {
    expect(earlierNote(0)).toBe('')
    expect(earlierNote(1)).toBe(' La final are și 1 întrebare din capitole mai vechi.')
    expect(earlierNote(3)).toBe(' La final are și 3 întrebări din capitole mai vechi.')
  })
})
