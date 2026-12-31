import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasUnreadNews, markNewsRead, NEWS, newsFor, type NewsItem } from '@/lib/whatsNew'

const item = (over: Partial<NewsItem>): NewsItem => ({ id: 'a', date: '2027-01-01', roles: ['STUDENT'], title: 't', text: 'x', ...over })

describe('whatsNew', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('the written list is newest first, with unique ids, a real day and somebody to read each', () => {
    expect(new Set(NEWS.map((n) => n.id)).size).toBe(NEWS.length)
    const dates = NEWS.map((n) => n.date)
    expect(dates).toEqual([...dates].sort().reverse())
    for (const n of NEWS) {
      expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(n.date))).toBe(false)
      expect(n.roles.length).toBeGreaterThan(0)
    }
  })

  it('shows each role only its own news', () => {
    const news = [item({ id: 'b', roles: ['TEACHER'] }), item({ id: 'a', roles: ['TEACHER', 'STUDENT'] })]
    expect(newsFor('STUDENT', news).map((n) => n.id)).toEqual(['a'])
    expect(newsFor('PARENT', news)).toEqual([])
  })

  it('is unread until opened, then again once something newer is written for that role', () => {
    const first = [item({ id: 'a' })]
    expect(hasUnreadNews('STUDENT', first)).toBe(true)
    markNewsRead('STUDENT', first)
    expect(hasUnreadNews('STUDENT', first)).toBe(false)

    expect(hasUnreadNews('STUDENT', [item({ id: 'b', roles: ['TEACHER'] }), ...first])).toBe(false)
    expect(hasUnreadNews('STUDENT', [item({ id: 'c' }), ...first])).toBe(true)
  })

  it('has no dot without news or with blocked storage', () => {
    expect(hasUnreadNews('PARENT', [item({})])).toBe(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => markNewsRead('STUDENT', [item({})])).not.toThrow()
    expect(hasUnreadNews('STUDENT', [item({})])).toBe(false)
  })
})
