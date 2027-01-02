import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminPaperScanPage } from '@/pages/AdminPaperScanPage'
import { ApiError, type PaperAttempt, type PaperPrintInfo } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getPaperPrint: vi.fn(), scanPaperFor: vi.fn(), choosePaperOptionAsTeacher: vi.fn(), submitPaperAsTeacher: vi.fn(),
  uploadPaperPageAsTeacher: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const info = (over: Partial<PaperPrintInfo> = {}): PaperPrintInfo => ({
  printId: 9, quizId: 3, quizTitle: 'Test fracții', classId: 2, className: '8B', variants: 2, letters: ['A', 'B'],
  token: 'tok', createdAt: '2026-12-01T08:00:00Z',
  students: [
    { studentId: 1, name: 'Ana', attemptId: 31, letter: 'A', status: 'SUBMITTED', pages: 2 },
    { studentId: 2, name: 'Mihai', attemptId: null, letter: null, status: null, pages: 0 },
  ],
  ...over,
})

const paper: PaperAttempt = {
  attemptId: 32, quizId: 3, quizTitle: 'Test fracții', letter: 'B', status: 'IN_PROGRESS', uploadUntil: null,
  photoItemId: 40, photoIds: [], choices: [], studentName: 'Mihai',
}

function renderPage() {
  renderWithQuery(
    <MemoryRouter initialEntries={['/admin/prints/9/scan']}>
      <Routes><Route path="/admin/prints/:printId/scan" element={<AdminPaperScanPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('AdminPaperScanPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('lists the class: who handed in (to grade) and, for the others, a scan button per variant', async () => {
    api.getPaperPrint.mockResolvedValue(info())
    api.scanPaperFor.mockResolvedValue(paper)
    renderPage()

    expect(await screen.findByText('8B · 1 din 2 lucrări trimise')).toBeInTheDocument()
    const roster = screen.getByTestId('scan-roster')
    expect(within(roster).getAllByText('Trimisă:')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Teste' })).toHaveAttribute('href', '/admin/quizzes')
    expect(within(roster).getByRole('link', { name: 'Corectează' })).toHaveAttribute('href', '/admin/grading?attempt=31')
    await userEvent.click(within(roster).getByRole('button', { name: 'Scanez · B' }))

    expect(api.scanPaperFor).toHaveBeenCalledWith(9, 2, 'B')
    expect(await screen.findByRole('heading', { name: 'Mihai · Varianta B' })).toBeInTheDocument()
  })

  it('says so when the class has no students', async () => {
    api.getPaperPrint.mockResolvedValue(info({ students: [] }))
    renderPage()
    expect(await screen.findByText('Niciun elev în clasă')).toBeInTheDocument()
  })

  it('shows the error when the printing does not load', async () => {
    api.getPaperPrint.mockRejectedValue(new ApiError(500, 'Tipărirea nu s-a încărcat.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Tipărirea nu s-a încărcat.')
  })

  it('keeps the list and shows why a scan could not start', async () => {
    api.getPaperPrint.mockResolvedValue(info())
    api.scanPaperFor.mockRejectedValue(new ApiError(409, 'Elevul a predat deja.'))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Scanez · A' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Elevul a predat deja.')
    expect(screen.getByTestId('scan-roster')).toBeInTheDocument()
  })
})
