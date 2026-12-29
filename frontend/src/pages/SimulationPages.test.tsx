import { screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulationIntroPage } from '@/pages/SimulationIntroPage'
import { SimulationReportPage } from '@/pages/SimulationReportPage'
import { SimulationSelfGradePage } from '@/pages/SimulationSelfGradePage'
import type { SimulationHistory, SimulationReport } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getSimulationHistory: vi.fn(),
  startSimulation: vi.fn(),
  getSimulationReport: vi.fn(),
  getSelfGradeSheet: vi.fn(),
  submitSelfGrade: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const history = (over: Partial<SimulationHistory> = {}): SimulationHistory => ({
  perWeek: 2, leftThisWeek: 2, grading: 'SELF', simulations: [], ...over,
})

const report: SimulationReport = {
  attemptId: 7, quizId: 9, status: 'GRADED', score: 62, maxScore: 90, grade: 7.2, selfGraded: true, target: 8,
  previous: [],
  sections: [
    { section: 'SUBIECTUL I', seconds: 38 * 60, recommendedMinutes: 20, points: 25, maxPoints: 30 },
    { section: 'SUBIECTUL al II-lea', seconds: 30 * 60, recommendedMinutes: 35, points: 20, maxPoints: 30 },
  ],
  items: [], lostChapters: [{ chapterId: 3, code: 'A3', title: 'Fracții', lost: 10 }], selfGradingOpen: false,
}

function renderAt(path: string) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/simulare" element={<SimulationIntroPage />} />
        <Route path="/simulare/:attemptId/raport" element={<SimulationReportPage />} />
        <Route path="/simulare/:attemptId/autoevaluare" element={<SimulationSelfGradePage />} />
        <Route path="/quizzes/:id/take" element={<p>pagina testului</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Simulare EN pages', () => {
  beforeEach(() => vi.clearAllMocks())

  it('starts a simulation and opens the paper in simulation mode', async () => {
    api.getSimulationHistory.mockResolvedValue(history())
    api.startSimulation.mockResolvedValue({ attemptId: 7, quizId: 9, resumed: false })
    renderAt('/simulare')
    expect(await screen.findByText(/Îți mai rămân 2/)).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('simulation-start'))
    expect(await screen.findByText('pagina testului')).toBeInTheDocument()
  })

  it('cannot start when none are left this week', async () => {
    api.getSimulationHistory.mockResolvedValue(history({ leftThisWeek: 0 }))
    renderAt('/simulare')
    expect(await screen.findByTestId('simulation-start')).toBeDisabled()
    expect(screen.getByText(/Revino luni/)).toBeInTheDocument()
  })

  it('shows the grade, the time per section and the lost chapters', async () => {
    api.getSimulationReport.mockResolvedValue(report)
    renderAt('/simulare/7/raport')
    expect(await screen.findByText('Nota 7,20')).toBeInTheDocument()
    expect(screen.getByText(/ținta ta: 8,00/)).toBeInTheDocument()
    expect(screen.getByText('38 min, recomandat ~20')).toBeInTheDocument()
    expect(screen.getByText('A3 · Fracții')).toBeInTheDocument()
  })

  it('self-grading saves only when every problem has points', async () => {
    api.getSelfGradeSheet.mockResolvedValue({
      attemptId: 7,
      items: [{ itemId: 1, number: '1', statement: 'Problema', points: 2, solution: 'barem', parts: [], photoIds: [] }],
    })
    api.submitSelfGrade.mockResolvedValue(report)
    api.getSimulationReport.mockResolvedValue(report)
    renderAt('/simulare/7/autoevaluare')
    const save = await screen.findByTestId('self-grade-save')
    expect(save).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: '2' }))
    await userEvent.click(save)
    expect(api.submitSelfGrade).toHaveBeenCalledWith(7, { itemPoints: { 1: 2 }, partPoints: {} })
    expect(await screen.findByText('Nota 7,20')).toBeInTheDocument()
  })
})
