import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProgressReport } from '@/lib/api'
import { clearCached } from '@/lib/queryClient'
import { ParentReportPage } from '@/pages/ParentReportPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getSentReport: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const report: ProgressReport = {
  studentId: 4, studentName: 'Ana Pop', classId: 2, className: '8A', teacherName: 'Prof X', from: '2026-09-01', to: '2027-01-31',
  grades: [], average: 8, classAverage: 7.5, chapters: [], estimate: { grade: null, low: null, high: null, target: null, history: [] }, lastSimulation: null,
  homework: { total: 0, onTime: 0, late: 0, missing: 0 }, activity: { activeDays: 3, longestStreak: 2 },
  strengths: [], toWork: [], teacherComment: 'Bravo, Ana!', sharedAt: '2026-12-01T10:00:00Z',
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/parent/children/4/rapoarte/9']}>
      <Routes><Route path="/parent/children/:childId/rapoarte/:reportId" element={<ParentReportPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('ParentReportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearCached()
  })

  it('shows the sent report of that child, with the child in the breadcrumbs, and prints it', async () => {
    api.getSentReport.mockResolvedValue(report)
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderPage()

    expect(await screen.findByText('Bravo, Ana!')).toBeInTheDocument()
    expect(api.getSentReport).toHaveBeenCalledWith(4, 9)
    expect(screen.getByRole('link', { name: 'Ana Pop' })).toHaveAttribute('href', '/parent/children/4')
    await userEvent.click(screen.getByRole('button', { name: 'Tipărește' }))
    expect(print).toHaveBeenCalled()
  })

  it('says why when the report cannot be read', async () => {
    api.getSentReport.mockRejectedValue(new Error('Raportul nu există.'))
    renderPage()
    expect(await screen.findByText('Raportul nu există.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tipărește' })).not.toBeInTheDocument()
  })
})
