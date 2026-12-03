import { describe, expect, it } from 'vitest'
import { type MistakeEntry, type MistakeChapterGroup } from '@/lib/api'
import { chapterHeading, homeMistakesLine, letterOf, sourceLabel, streakLine, studentAnswerOf } from '@/lib/mistakeNotebook'

const entry = (over: Partial<MistakeEntry> = {}): MistakeEntry => ({
  id: 1, itemId: 10, source: 'TEST', quizTitle: 'Test', type: 'SINGLE_CHOICE', statement: 's', image: null, points: 5,
  options: [
    { id: 100, position: 0, text: '3', correct: false },
    { id: 101, position: 1, text: '4', correct: true },
  ],
  selectedOptionId: 100, numericAnswer: null, attemptId: 7, photoIds: [], awardedPoints: 0, keyHidden: false,
  solution: 'x', correctNumeric: null, parts: [], teacherComment: null, mistakeNote: null, studentNote: null,
  chapter: null, learned: false, correctStreak: 0, firstWrongAt: '2026-12-01T10:00:00Z', lastWrongAt: '2026-12-01T10:00:00Z',
  ...over,
})

const group = (over: Partial<MistakeChapterGroup> = {}): MistakeChapterGroup => ({
  chapterId: 3, code: 'A3', title: 'Fracții', open: 4, learned: 2, entries: [], ...over,
})

describe('mistakeNotebook', () => {
  it('heads a chapter with its code, title and counts', () => {
    expect(chapterHeading(group())).toBe('A3 Fracții · 4 de lucrat · 2 învățate')
    expect(chapterHeading(group({ open: 1, learned: 1 }))).toBe('A3 Fracții · 1 de lucrat · 1 învățată')
    expect(chapterHeading(group({ code: null, title: 'Fără capitol EN', open: 2, learned: 0 }))).toBe('Fără capitol EN · 2 de lucrat')
  })

  it('names where the mistake came from', () => {
    expect(sourceLabel('TEST')).toBe('Test')
    expect(sourceLabel('REVIEW')).toBe('Recapitulare')
    expect(sourceLabel('PRACTICE')).toBe('Exersare')
  })

  it('says how far the student is from learned', () => {
    expect(streakLine(entry())).toBe('Rezolv-o corect de 2 ori, în zile diferite.')
    expect(streakLine(entry({ correctStreak: 1 }))).toBe('Încă o dată corect, altă zi, și e învățată.')
    expect(streakLine(entry({ learned: true, correctStreak: 2 }))).toBe('Învățat ✓')
  })

  it('shows the student answer as a letter, a number or the photos', () => {
    expect(letterOf(0)).toBe('A')
    expect(studentAnswerOf(entry())).toBe('Ai ales varianta A: 3')
    expect(studentAnswerOf(entry({ type: 'NUMERIC', options: [], selectedOptionId: null, numericAnswer: '2,5' }))).toBe('Ai scris: 2,5')
    expect(studentAnswerOf(entry({ type: 'OPEN', options: [], selectedOptionId: null, photoIds: [1, 2], awardedPoints: 3 })))
      .toBe('Rezolvarea ta (2 pagini): 3 p din 5')
    expect(studentAnswerOf(entry({ selectedOptionId: null, attemptId: null }))).toBeNull()
  })

  it('puts the home line on the chapter with most to do', () => {
    expect(homeMistakesLine({ open: 0, learned: 3, chapters: [] })).toBeNull()
    expect(homeMistakesLine({
      open: 5, learned: 0, chapters: [group({ open: 2, code: 'A1', title: 'X' }), group({ open: 3 })],
    })).toBe('3 greșeli de lucrat din A3')
    expect(homeMistakesLine({ open: 1, learned: 0, chapters: [group({ open: 1 })] })).toBe('1 greșeală de lucrat din A3')
  })
})
