import { describe, expect, it } from 'vitest'
import type { FormulaEntry } from '@/lib/api'
import { groupByChapter, moveEntry } from '@/lib/formulaSheet'

const e = (id: number, code: string | null): FormulaEntry => ({
  id, formulaId: id, slug: `f${id}`, chapterId: code ? 1 : null, chapterCode: code, chapterTitle: code ? `Capitol ${code}` : null,
  name: `F${id}`, latex: '$x$', note: null, position: id, box: 1, dueOn: null, own: false,
})

describe('formulaSheet', () => {
  it('groups by EN chapter, algebra before geometry by number, the rest last', () => {
    const groups = groupByChapter([e(1, 'G2'), e(2, null), e(3, 'A10'), e(4, 'A2'), e(5, 'A2')])
    expect(groups.map((g) => g.key)).toEqual(['A2', 'A10', 'G2', '—'])
    expect(groups[0].entries.map((x) => x.id)).toEqual([4, 5])
    expect(groups[3].title).toBe('Altele')
  })

  it('moves a formula within its chapter, never past the edge', () => {
    const list = [e(1, 'A2'), e(2, 'G1'), e(3, 'A2')]
    expect(moveEntry(list, 3, -1).map((x) => x.id)).toEqual([3, 2, 1])
    expect(moveEntry(list, 1, -1)).toBe(list)
    expect(moveEntry(list, 2, 1)).toBe(list)
  })
})
