import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulationReportPage } from '@/pages/SimulationReportPage'
import { ApiError, type SimulationReport } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getSimulationReport: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const report = (over: Partial<SimulationReport> = {}): SimulationReport => ({
  attemptId: 7, quizId: 3, status: 'GRADED', score: 72, maxScore: 90, grade: 8.2, selfGraded: false, target: 9,
  previous: [], items: [
    { itemId: 1, number: 'I.1', section: 'SUBIECTUL I', seconds: 600, awarded: 5, points: 5 },
    { itemId: 2, number: 'III.2', section: 'SUBIECTUL III', seconds: 1500, awarded: 2, points: 10 },
  ],
  sections: [
    { section: 'SUBIECTUL I', seconds: 600, recommendedMinutes: 20, points: 30, maxPoints: 30 },
    { section: 'SUBIECTUL III', seconds: 1500, recommendedMinutes: 40, points: 22, maxPoints: 30 },
  ],
  lostChapters: [{ chapterId: 4, code: 'G5', title: 'Arii', lost: 8 }], selfGradingOpen: false, ...over,
})

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/simulare/7/raport']}>
      <Routes><Route path="/simulare/:attemptId/raport" element={<SimulationReportPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('SimulationReportPage', () => {
  beforeEach(() => {
    api.getSimulationReport.mockReset()
  })

  it('shows the grade against the target, the time per section and where points were lost', async () => {
    api.getSimulationReport.mockResolvedValue(report())
    renderPage()

    expect(await screen.findByTestId('simulation-grade')).toHaveTextContent('Nota 8,20')
    expect(screen.getByTestId('simulation-grade')).toHaveTextContent('72 din 90 puncte · ținta ta: 9,00')
    expect(api.getSimulationReport).toHaveBeenCalledWith(7)
    expect(screen.getByTestId('simulation-sections')).toHaveTextContent('25 min, recomandat ~40')
    expect(screen.getByText(/Cel mai mult ai stat la: III.2 \(25 min\)/)).toBeInTheDocument()
    expect(screen.getByTestId('simulation-lost')).toHaveTextContent('G5 · Arii−8 p')
  })

  it('before the problems are graded: the points so far, and the self-grading link when it is open', async () => {
    api.getSimulationReport.mockResolvedValue(report({ score: null, grade: null, selfGradingOpen: true }))
    renderPage()

    const grade = await screen.findByTestId('simulation-grade')
    expect(grade).toHaveTextContent('problemele așteaptă corectura')
    expect(grade).toHaveTextContent('52 din 90 puncte până acum')
    expect(screen.getByRole('link', { name: 'Corectează-ți problemele' })).toHaveAttribute('href', '/simulare/7/autoevaluare')
  })

  it('shows the error when the report does not load', async () => {
    api.getSimulationReport.mockRejectedValue(new ApiError(403, 'Nu e simularea ta.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Nu e simularea ta.')
  })
})
