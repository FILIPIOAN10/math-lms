import { describe, expect, it } from 'vitest'
import type { Role } from '@/lib/api'
import { navItems, sideNavGroups } from '@/lib/roles'

const ROLES: Role[] = ['STUDENT', 'PARENT', 'PRINCIPAL', 'ADMIN', 'TEACHER']

describe('sideNavGroups', () => {
  it.each(ROLES)('keeps every link of %s exactly once, in groups of at most 7', (role) => {
    const groups = sideNavGroups(role)
    const shown = groups.flatMap((g) => g.items.map((i) => i.to))
    expect([...shown].sort()).toEqual(navItems(role).map((i) => i.to).sort())
    expect(new Set(shown).size).toBe(shown.length)
    for (const g of groups) expect(g.items.length).toBeLessThanOrEqual(7)
  })

  it('gives a parent one group without a heading', () => {
    expect(sideNavGroups('PARENT')).toEqual([{ title: null, items: navItems('PARENT') }])
  })

  it('gives a student five plain links and two collapsible groups', () => {
    const groups = sideNavGroups('STUDENT')
    expect(groups.map((g) => [g.title, g.collapsible === true, g.items.length]))
      .toEqual([[null, false, 5], ['Exersez', true, 3], ['Examen EN', true, 4]])
  })

  it('keeps the staff groups fixed (never collapsible)', () => {
    expect(sideNavGroups('TEACHER').some((g) => g.collapsible)).toBe(false)
  })
})
