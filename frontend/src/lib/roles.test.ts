import { describe, expect, it } from 'vitest'
import type { Role } from '@/lib/api'
import { isNavActive, navItems, PRACTICE_PAGES, secondaryNavItems, sideNavGroups, STUDENT_INNER_PAGES, tabBarItems } from '@/lib/roles'

const ROLES: Role[] = ['STUDENT', 'PARENT', 'PRINCIPAL', 'ADMIN', 'TEACHER']

describe('tabBarItems', () => {
  it.each(ROLES)('reaches on a phone every page the side menu has for %s, each once', (role) => {
    const { main, more, rare } = tabBarItems(role)
    expect([...main, ...more, ...rare]).toEqual([...navItems(role), ...secondaryNavItems(role)])
  })
})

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

  it('gives a student five links that all fit the tab bar, with every other page inside one of them', () => {
    const links = navItems('STUDENT')
    expect(links.map((i) => i.to)).toEqual(['/', '/quizzes', '/exersez', '/progress', '/mesaje'])
    expect(tabBarItems('STUDENT')).toEqual({ main: links, more: [], rare: [] })

    const parentOf = (pathname: string) => links.filter((i) => isNavActive(i, pathname)).map((i) => i.to)
    for (const { to } of PRACTICE_PAGES) expect(parentOf(to)).toEqual(['/exersez'])
    // Exactly one link is lit on each inner page: none is left without a place in the menu.
    for (const { to } of STUDENT_INNER_PAGES) expect(parentOf(to)).toHaveLength(1)
    expect(parentOf('/calendar')).toEqual(['/'])
    expect(parentOf('/capitole/3/exersare')).toEqual(['/exersez'])
    expect(parentOf('/account')).toEqual([])
  })
})
