import { act, screen } from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError, type AttemptResultViewDto, type FormulaEntry, type MistakeEntry, type ProgressReport,
} from '@/lib/api'

const api = vi.hoisted(() => ({
  listClassReports: vi.fn(),
  previewReport: vi.fn(),
  getFormulaSheet: vi.fn(),
  getMistakeNotebook: vi.fn(),
  getChildAttemptResult: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const auth = vi.hoisted(() => ({ value: { user: { fullName: 'Ana Maria Pop' } as { fullName: string } | null } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

import { FormulaSheetPrintPage } from '@/pages/FormulaSheetPrintPage'
import { MistakeNotebookPrintPage } from '@/pages/MistakeNotebookPrintPage'
import { ParentAttemptResultPage } from '@/pages/ParentAttemptResultPage'
import { PrintReportsPage } from '@/pages/PrintReportsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

/** The four print/read-only pages: what they load, what they show, and that the print dialog opens by itself. */

const report = (studentId: number, studentName: string): ProgressReport => ({
  studentId, studentName, classId: 2, className: '8A', teacherName: 'Prof X', from: '2026-09-01', to: '2027-01-31',
  grades: [{ title: 'Fracții', date: '2026-10-05', grade: 8, classAverage: 7 }], average: 8, classAverage: 7.5,
  chapters: [{ code: 'A1', title: 'Numere', percent: 85, questions: 6 }],
  estimate: { grade: 7.25, low: 6.5, high: 8, target: 9, history: [] }, lastSimulation: { date: '2026-11-20', grade: 7.4 },
  homework: { total: 4, onTime: 2, late: 1, missing: 1 }, activity: { activeDays: 12, longestStreak: 5 },
  strengths: [], toWork: [], teacherComment: null, sharedAt: null,
})

const formula = (id: number, name: string, over: Partial<FormulaEntry> = {}): FormulaEntry => ({
  id, formulaId: id, slug: null, chapterId: 1, chapterCode: 'G5', chapterTitle: 'Arii', name, latex: '$A = l^2$',
  note: null, position: id, box: 1, dueOn: null, own: false, ...over,
})

const mistake = (over: Partial<MistakeEntry> = {}): MistakeEntry => ({
  id: 1, itemId: 10, source: 'TEST', quizTitle: 'Simulare', type: 'SINGLE_CHOICE', statement: 'Cât face 2+2?', image: null,
  points: 5,
  options: [
    { id: 100, position: 0, text: '3', correct: false },
    { id: 101, position: 1, text: '4', correct: true },
  ],
  selectedOptionId: 100, numericAnswer: null, attemptId: 7, photoIds: [], awardedPoints: 0, keyHidden: false,
  solution: '2+2=4', correctNumeric: null, parts: [], teacherComment: null, mistakeNote: null,
  studentNote: null, chapter: { id: 3, code: 'A3', title: 'Fracții', ready: true, revisionTopic: null },
  learned: false, correctStreak: 0, firstWrongAt: '2026-12-01T10:00:00Z', lastWrongAt: '2026-12-01T10:00:00Z',
  ...over,
})

const result = (over: Partial<AttemptResultViewDto> = {}): AttemptResultViewDto => ({
  attemptId: 50, quizTitle: 'Teză', status: 'GRADED', finalScore: 8, maxScore: 10, items: [], mode: 'TEST',
  teacherComment: null, quizId: 7, practiceAllowed: false, ...over,
})

function at(path: string, pattern: string, element: React.ReactElement) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={pattern} element={element} /></Routes>
    </MemoryRouter>,
  )
}

describe('print pages', () => {
  let print: ReturnType<typeof vi.fn>

  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    print = vi.fn()
    vi.stubGlobal('print', print)
    auth.value = { user: { fullName: 'Ana Maria Pop' } }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  describe('PrintReportsPage', () => {
    const page = () => at('/admin/classes/2/rapoarte/tipar?from=2026-09-01&to=2027-01-31',
      '/admin/classes/:classId/rapoarte/tipar', <PrintReportsPage />)

    it('loads every student’s report for the period, one per A4 page, then opens the print dialog', async () => {
      api.listClassReports.mockResolvedValue([{ studentId: 4 }, { studentId: 5 }])
      api.previewReport.mockImplementation((_c: number, id: number) =>
        Promise.resolve(report(id, id === 4 ? 'Ana Pop' : 'Ion Rus')))
      page()

      expect(await screen.findByTestId('print-reports')).toHaveTextContent('Ana Pop')
      expect(screen.getByTestId('print-reports')).toHaveTextContent('Ion Rus')
      expect(api.listClassReports).toHaveBeenCalledWith(2, '2026-09-01', '2027-01-31')
      expect(api.previewReport).toHaveBeenCalledWith(2, 5, '2026-09-01', '2027-01-31')
      await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1), { timeout: 2000 })
    })

    it('prints once: coming back from the print dialog neither reloads the reports nor prints again', async () => {
      api.listClassReports.mockResolvedValue([{ studentId: 4 }])
      api.previewReport.mockResolvedValueOnce(report(4, 'Ana Pop')).mockResolvedValue(report(4, 'Ana Pop (nou)'))
      const { client } = page()
      await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1), { timeout: 2000 })

      // a save elsewhere marks everything stale, then the window gets its focus back from the dialog
      await act(async () => {
        await client.invalidateQueries({ refetchType: 'none' })
        focusManager.setFocused(false)
        focusManager.setFocused(true)
      })
      focusManager.setFocused(undefined)
      await act(() => new Promise((r) => setTimeout(r, 700)))

      expect(api.listClassReports).toHaveBeenCalledTimes(1)
      expect(print).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('print-reports')).not.toHaveTextContent('(nou)')
    })

    it('a class without reports says so and prints nothing', async () => {
      api.listClassReports.mockResolvedValue([])
      page()

      expect(await screen.findByText('Niciun raport de tipărit')).toBeInTheDocument()
      await act(() => new Promise((r) => setTimeout(r, 700)))
      expect(print).not.toHaveBeenCalled()
    })

    it('a failed load shows why', async () => {
      api.listClassReports.mockRejectedValue(new ApiError(403, 'Nu e clasa ta.'))
      page()

      expect(await screen.findByText(/Nu e clasa ta/)).toBeInTheDocument()
    })
  })

  describe('FormulaSheetPrintPage', () => {
    it('prints the sheet by chapter with the student’s first name, notes included', async () => {
      api.getFormulaSheet.mockResolvedValue({
        entries: [
          formula(1, 'Aria pătratului', { note: 'latura la pătrat' }),
          formula(2, 'Procent', { chapterId: 2, chapterCode: 'A3', chapterTitle: 'Procente' }),
        ],
        dueToday: 0, classSheet: 0,
      })
      renderWithQuery(<FormulaSheetPrintPage />)

      expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Fișa de formule – Pop – EN')
      const chapters = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
      expect(chapters).toEqual(['A3 · Procente', 'G5 · Arii'])
      expect(screen.getByText('(latura la pătrat)', { exact: false })).toBeInTheDocument()
      await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1), { timeout: 2000 })
    })

    it('without a name the title has no dash, and a failed load shows why', async () => {
      auth.value = { user: null }
      api.getFormulaSheet.mockResolvedValueOnce({ entries: [], dueToday: 0, classSheet: 0 })
      const { unmount } = renderWithQuery(<FormulaSheetPrintPage />)
      expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^Fișa de formule – EN$/)
      unmount()

      api.getFormulaSheet.mockRejectedValue(new ApiError(500, 'Fișa nu s-a încărcat.'))
      renderWithQuery(<FormulaSheetPrintPage />)
      expect(await screen.findByText(/Fișa nu s-a încărcat/)).toBeInTheDocument()
    })
  })

  describe('MistakeNotebookPrintPage', () => {
    const page = () => at('/caiet-greseli/tipar', '/caiet-greseli/tipar', <MistakeNotebookPrintPage />)

    it('shows the open mistakes by chapter, read-only, and prints on demand', async () => {
      api.getMistakeNotebook.mockResolvedValue({
        open: 1, learned: 0,
        chapters: [{ chapterId: 3, code: 'A3', title: 'Fracții', open: 1, learned: 0, entries: [mistake()] }],
      })
      page()

      expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent('A3 Fracții · 1 de lucrat')
      expect(screen.getByText('Cât face 2+2?')).toBeInTheDocument()
      expect(api.getMistakeNotebook).toHaveBeenCalledWith('open')
      expect(screen.getByRole('link', { name: '← Înapoi la caiet' })).toHaveAttribute('href', '/caiet-greseli')
      expect(print).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('button', { name: 'Tipărește / Salvează ca PDF' }))
      expect(print).toHaveBeenCalledTimes(1)
    })

    it('an empty notebook says there is nothing to work on', async () => {
      api.getMistakeNotebook.mockResolvedValue({ open: 0, learned: 0, chapters: [] })
      page()

      expect(await screen.findByText('Nicio greșeală de lucrat.')).toBeInTheDocument()
    })

    it('a failed load shows why and printing stays off', async () => {
      api.getMistakeNotebook.mockRejectedValue(new ApiError(500, 'Caietul nu s-a încărcat.'))
      page()

      expect(await screen.findByText(/Caietul nu s-a încărcat/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Tipărește / Salvează ca PDF' })).toBeDisabled()
    })
  })

  describe('ParentAttemptResultPage', () => {
    const page = () => at('/parent/children/4/attempts/50', '/parent/children/:childId/attempts/:attemptId',
      <ParentAttemptResultPage />)

    it('shows the child’s result with a way back to the child’s tests', async () => {
      api.getChildAttemptResult.mockResolvedValue(result())
      page()

      expect(await screen.findByTestId('result-score')).toHaveTextContent('8')
      expect(api.getChildAttemptResult).toHaveBeenCalledWith(4, 50)
      expect(screen.getByRole('link', { name: '← Testele copilului' })).toHaveAttribute('href', '/parent/children/4')
      expect(document.title).toContain('Teză')
    })

    it('„Am văzut” is offered on a final grade only', async () => {
      api.getChildAttemptResult.mockResolvedValue({ ...result(), status: 'SUBMITTED', finalScore: null })
      const { unmount } = page()
      await screen.findByText('Teză')
      expect(screen.queryByRole('button', { name: 'Am văzut' })).toBeNull()
      unmount()

      api.getChildAttemptResult.mockResolvedValue({ ...result(), parentSeenAt: '2026-12-31T10:00:00Z' })
      page()
      expect(await screen.findByTestId('parent-seen')).toHaveTextContent('31 dec. 2026')
    })

    it('a result the parent may not see shows why', async () => {
      api.getChildAttemptResult.mockRejectedValue(new ApiError(403, 'Nu e copilul tău.'))
      page()

      expect(await screen.findByText(/Nu e copilul tău/)).toBeInTheDocument()
    })
  })
})
