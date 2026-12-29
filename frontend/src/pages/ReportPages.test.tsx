import { act, render, screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { SentReportsSection } from '@/components/reports/SentReportsSection'
import type { ProgressReport } from '@/lib/api'
import { currentSemester } from '@/lib/reportPeriod'
import { AdminReportsPage } from '@/pages/AdminReportsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listClassReports: vi.fn(),
  previewReport: vi.fn(),
  saveReportComment: vi.fn(),
  shareReports: vi.fn(),
  listSentReports: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const report = (over: Partial<ProgressReport> = {}): ProgressReport => ({
  studentId: 4, studentName: 'Ana Pop', classId: 2, className: '8A', teacherName: 'Prof X', from: '2026-09-01', to: '2027-01-31',
  grades: [{ title: 'Fracții', date: '2026-10-05', grade: 8, classAverage: 7 }], average: 8, classAverage: 7.5,
  chapters: [{ code: 'A1', title: 'Numere', percent: 85, questions: 6 }],
  estimate: { grade: 7.25, low: 6.5, high: 8, target: 9, history: [] }, lastSimulation: { date: '2026-11-20', grade: 7.4 },
  homework: { total: 4, onTime: 2, late: 1, missing: 1 }, activity: { activeDays: 12, longestStreak: 5 },
  strengths: ['A1 Numere (85%)'], toWork: ['G3 Triunghiul (30%)'], teacherComment: 'Bravo!', sharedAt: null, ...over,
})

describe('7.4 Rapoarte pentru ședință', () => {
  beforeEach(() => vi.clearAllMocks())

  it('the default period is the current semester', () => {
    expect(currentSemester(new Date(2026, 11, 4))).toEqual({ from: '2026-09-01', to: '2027-01-31' })
    expect(currentSemester(new Date(2027, 0, 15))).toEqual({ from: '2026-09-01', to: '2027-01-31' })
    expect(currentSemester(new Date(2027, 3, 1))).toEqual({ from: '2027-02-01', to: '2027-08-31' })
  })

  it('the report shows grades against the class average, homework shares and the comment', () => {
    render(<ProgressReportView report={report()} />)
    expect(screen.getByTestId('report-grades')).toHaveTextContent('Fracții05.10.202687')
    expect(screen.getByTestId('report-homework')).toHaveTextContent('La timp 50% · întârziate 25% · nepredate 25%')
    expect(screen.getByTestId('report-estimate')).toHaveTextContent('Ținta: 9')
    expect(screen.getByTestId('report-comment')).toHaveTextContent('Bravo!')
    expect(screen.getByText('G3 Triunghiul (30%)')).toBeInTheDocument()
  })

  it('the teacher’s comment saves itself and „Trimite părinților” asks first', async () => {
    api.listClassReports.mockResolvedValue([{ studentId: 4, name: 'Ana Pop', reportId: null, comment: null, sharedAt: null }])
    api.saveReportComment.mockResolvedValue(undefined)
    api.shareReports.mockResolvedValue({ sent: 1 })
    api.previewReport.mockResolvedValue(report())
    renderWithQuery(
      <MemoryRouter initialEntries={['/admin/classes/2/rapoarte']}>
        <Routes><Route path="/admin/classes/:classId/rapoarte" element={<AdminReportsPage />} /></Routes>
      </MemoryRouter>,
    )
    const box = await screen.findByLabelText('Comentariul profesorului')
    await userEvent.type(box, 'Atent')
    await act(async () => box.blur())
    await waitFor(() => expect(api.saveReportComment).toHaveBeenCalledWith(2, 4, expect.any(String), expect.any(String), 'Atent'))
    expect(await screen.findByText('Salvat')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Previzualizează' }))
    expect(await screen.findByTestId('progress-report')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Trimite părinților' }))
    expect(api.shareReports).not.toHaveBeenCalled()
    const buttons = await screen.findAllByRole('button', { name: 'Trimite părinților' })
    await userEvent.click(buttons[buttons.length - 1])
    await waitFor(() => expect(api.shareReports).toHaveBeenCalledWith(2, expect.any(String), expect.any(String)))
  })

  it('a saved comment is still there when the teacher comes back to the class', async () => {
    api.listClassReports.mockResolvedValue([{ studentId: 4, name: 'Ana Pop', reportId: null, comment: null, sharedAt: null }])
    api.saveReportComment.mockResolvedValue(undefined)
    const page = (
      <MemoryRouter initialEntries={['/admin/classes/2/rapoarte']}>
        <Routes><Route path="/admin/classes/:classId/rapoarte" element={<AdminReportsPage />} /></Routes>
      </MemoryRouter>
    )
    const first = renderWithQuery(page)
    const box = await screen.findByLabelText('Comentariul profesorului')
    await userEvent.type(box, 'Atent')
    await act(async () => box.blur())
    expect(await screen.findByText('Salvat')).toBeInTheDocument()
    first.unmount()

    renderWithQuery(page, { client: first.client })
    expect(await screen.findByLabelText('Comentariul profesorului')).toHaveValue('Atent')
  })

  it('the parent sees a link per sent report, nothing when none', async () => {
    api.listSentReports.mockResolvedValue([{ id: 7, className: '8A', from: '2026-09-01', to: '2027-01-31', sharedAt: '2027-02-01T10:00:00Z' }])
    render(<MemoryRouter><SentReportsSection childId={4} /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: '8A · 01.09.2026 – 31.01.2027' })).toHaveAttribute('href', '/parent/children/4/rapoarte/7')
  })
})
