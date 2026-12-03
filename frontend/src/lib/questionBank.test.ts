import { describe, expect, it } from 'vitest'
import { successLine } from '@/lib/questionBank'

describe('successLine', () => {
  it('says the rate and how many answers it is from', () => {
    expect(successLine(null, 0)).toBe('niciun răspuns încă')
    expect(successLine(100, 1)).toBe('100% din 1 răspuns')
    expect(successLine(60, 12)).toBe('60% din 12 răspunsuri')
    expect(successLine(35, 24)).toBe('35% din 24 de răspunsuri')
  })
})
