import { describe, expect, it } from 'vitest'
import { commonMistakes, hardest, lostPoints, pointsText } from '@/lib/quizStats'
import type { OptionStat, PartStat, QuizItemStat } from '@/lib/api'

const option = (id: number, chosen: number, correct = false): OptionStat => ({
  id, letter: 'b', text: 'x', correct, chosen, mistake: null,
})

const item = (options: OptionStat[]) => ({ options } as QuizItemStat)

/** A requirement, or a whole problem without any (`partId` null). */
const part = (partId: number | null, averagePoints: number, points: number): PartStat => ({
  partId, label: partId === null ? null : 'b', statement: null, points, averagePoints, full: 0, none: 0,
})

const problem = (itemId: number, ...parts: PartStat[]) => ({ itemId, correctRate: null, parts } as unknown as QuizItemStat)
const grila = (itemId: number, correctRate: number | null) => ({ itemId, correctRate, parts: [] } as unknown as QuizItemStat)

describe('commonMistakes', () => {
  it('lists the wrong options most students chose, most chosen first', () => {
    const numbered = [
      { label: '1', item: item([option(1, 9, true), option(2, 3)]) },
      { label: '2', item: item([option(3, 2, true), option(4, 8)]) },
    ]

    expect(commonMistakes(numbered, 12).map((m) => [m.label, m.option.id])).toEqual([['2', 4], ['1', 2]])
  })

  it('leaves out the right answer, a single slip and what a small share chose', () => {
    const numbered = [{ label: '1', item: item([option(1, 20, true), option(2, 1), option(3, 3)]) }]

    expect(commonMistakes(numbered, 24)).toEqual([])
  })

  it('leaves out the option the strongest students say is the right one', () => {
    const suspect = { ...item([option(1, 2, true), option(2, 6)]), suspect: { letter: 'b', chosen: 3, strong: 3 } } as QuizItemStat

    expect(commonMistakes([{ label: '1', item: suspect }], 8)).toEqual([])
  })

  it('shows at most three', () => {
    const numbered = [{ label: '1', item: item([option(1, 5), option(2, 5), option(3, 5), option(4, 5)]) }]

    expect(commonMistakes(numbered, 20)).toHaveLength(3)
  })

  it('has nothing to say about an open question', () => {
    expect(commonMistakes([{ label: '1', item: item([]) }], 10)).toEqual([])
  })
})

describe('lostPoints', () => {
  const lost = (graded: number, ...items: QuizItemStat[]) =>
    lostPoints(items.map((i) => ({ item: i, label: `III.${i.itemId}` })), graded).map((l) => [l.label, l.part.partId])

  it('lists the requirements where the class earned under 70% of the points, the weakest first', () => {
    expect(lost(12,
      problem(1, part(11, 1.8, 2), part(12, 0.9, 3)),
      problem(2, part(21, 1, 2), part(22, 2.1, 3)), // b) is exactly 70%: good enough, as on „Pe elevi”
    )).toEqual([['III.1', 12], ['III.2', 21]])
  })

  it('counts a problem without requirements as a whole', () => {
    expect(lost(2, problem(1, part(null, 4, 10)))).toEqual([['III.1', null]])
  })

  it('shows at most three', () => {
    expect(lost(12, problem(1, part(11, 0, 2), part(12, 0, 2), part(13, 0, 2), part(14, 0, 2)))).toHaveLength(3)
  })

  it('has nothing to say from a single paper, or about a requirement worth nothing', () => {
    expect(lost(1, problem(1, part(11, 0, 2)))).toEqual([])
    expect(lost(12, problem(1, part(11, 0, 0)))).toEqual([])
  })
})

describe('hardest', () => {
  it('compares the questions with the requirements of the problems', () => {
    expect(hardest([grila(1, 0.5), problem(2, part(21, 1.8, 2), part(22, 0.9, 3))])).toMatchObject({ itemId: 2, partId: 22 })
    expect(hardest([grila(1, 0.25), problem(2, part(21, 1.8, 2))])).toMatchObject({ itemId: 1, partId: null })
    expect(hardest([grila(1, 0.5), problem(2, part(null, 4, 10))])).toMatchObject({ itemId: 2, partId: null })
  })

  it('needs two to compare; one worth nothing does not count', () => {
    expect(hardest([problem(2, part(21, 0, 2), part(22, 0, 0))])).toBeNull()
    expect(hardest([grila(1, null), grila(2, 0.5)])).toBeNull()
  })

  it('marks nothing when nobody lost a point', () => {
    expect(hardest([grila(1, 1), problem(2, part(21, 2, 2))])).toBeNull()
  })
})

describe('pointsText', () => {
  it('says how many have all the points and, only when some do, how many have none', () => {
    expect(pointsText({ ...part(1, 1.8, 2), full: 9, none: 1 }, 12)).toBe('9 din 12 cu punctaj maxim · 1 cu 0 puncte')
    expect(pointsText({ ...part(1, 1.8, 2), full: 9, none: 0 }, 12)).toBe('9 din 12 cu punctaj maxim')
  })
})
