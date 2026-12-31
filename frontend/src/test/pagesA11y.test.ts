import { describe, expect, it } from 'vitest'
import app from '@/App.tsx?raw'

const tests = import.meta.glob<string>('/src/**/*.test.tsx', { query: '?raw', import: 'default', eager: true })

/** The pages App.tsx opens. Sign-in sits behind LoginRoute, and the start page is one per role: these are named here. */
function pagesOf(source: string): string[] {
  const names = [...source.matchAll(/<(\w+Page)\b/g)].map((m) => m[1])
  return [...new Set([...names, 'LoginPage', 'StudentHome', 'ParentHome', 'TeacherHome', 'PrincipalHome'])]
    .filter((name) => name !== 'LoadingPage').sort()
}

/** Every page has a test file that calls axeAfterEach() (test/axe.ts), so a new page cannot arrive unchecked. */
describe('accessibility of the pages', () => {
  const pages = pagesOf(app)

  it('reads the pages from the routes', () => {
    expect(pages).toEqual(expect.arrayContaining(['LoginPage', 'TakeQuizPage', 'ParentChildPage', 'AdminQuizzesPage', 'PrincipalClassPage']))
  })

  it.each(pages)('%s goes through axe after each of its tests', (page) => {
    const checked = Object.values(tests).some((source) =>
      new RegExp(`<${page}\\b`).test(source) && /^axeAfterEach\(\)$/m.test(source))
    expect(checked, `call axeAfterEach() in the test file of ${page}`).toBe(true)
  })
})

/** The same for the figures a student moves (components/figures): each file has its own test, checked by axe. */
describe('accessibility of the figures that move', () => {
  const parts = ['DragPoint', 'FigureFrame'] // drawn by every figure, so checked with each
  const figures = Object.keys(import.meta.glob('/src/components/figures/*.tsx'))
    .map((file) => file.split('/').pop()!.replace('.tsx', ''))
    .filter((name) => !name.endsWith('.test') && !parts.includes(name))

  it('finds them', () => {
    expect(figures).toEqual(expect.arrayContaining(['TriangleAngles', 'LinearFunction']))
  })

  it.each(figures)('%s goes through axe after each of its tests', (name) => {
    expect(tests[`/src/components/figures/${name}.test.tsx`] ?? '').toMatch(/^axeAfterEach\(\)$/m)
  })
})
