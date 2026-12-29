import { describe, expect, it } from 'vitest'
import app from '@/App.tsx?raw'

const tests = import.meta.glob<string>('/src/**/*.test.tsx', { query: '?raw', import: 'default', eager: true })

/**
 * The pages App.tsx opens for somebody who is neither a teacher nor a principal. Sign-in sits behind LoginRoute, and
 * the start page is one per role: these are named here.
 */
function studentAndParentPages(source: string): string[] {
  const others = source.match(/<AdminRoute[^>]*>[\s\S]*?<\/AdminRoute>|<RoleRoute role="PRINCIPAL">[\s\S]*?<\/RoleRoute>/g) ?? []
  const names = [...source.matchAll(/<(\w+Page)\b/g)].map((m) => m[1])
  const theirs = names.filter((name) => !others.some((route) => route.includes(`<${name} `)))
  return [...new Set([...theirs, 'LoginPage', 'StudentHome', 'ParentHome'])].filter((name) => name !== 'LoadingPage').sort()
}

/**
 * Every page a student, a parent or a visitor can open has a test file that calls axeAfterEach() (test/axe.ts), so a
 * new page cannot arrive unchecked.
 */
describe('accessibility of the student and parent pages', () => {
  const pages = studentAndParentPages(app)

  it('reads the pages from the routes', () => {
    expect(pages).toEqual(expect.arrayContaining(['LoginPage', 'TakeQuizPage', 'ParentChildPage', 'MessagesPage', 'AnnouncementsPage']))
    expect(pages).not.toContain('AdminQuizzesPage')
    expect(pages).not.toContain('PrincipalClassPage')
  })

  it.each(pages)('%s goes through axe after each of its tests', (page) => {
    const checked = Object.values(tests).some((source) =>
      new RegExp(`<${page}\\b`).test(source) && /^axeAfterEach\(\)$/m.test(source))
    expect(checked, `call axeAfterEach() in the test file of ${page}`).toBe(true)
  })
})
