import { screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulationIntroPage } from '@/pages/SimulationIntroPage'
import { ApiError, type SimulationHistory, type SimulationSummary } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getSimulationHistory: vi.fn(), startSimulation: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const past = (over: Partial<SimulationSummary> = {}): SimulationSummary => ({
  attemptId: 7, quizId: 3, status: 'GRADED', startedAt: '2026-11-30T09:00:00Z', score: 72, maxScore: 90, grade: 8.2,
  selfGraded: false, minutes: 110, ...over,
})
const history = (over: Partial<SimulationHistory> = {}): SimulationHistory => ({
  perWeek: 2, leftThisWeek: 1, grading: 'TEACHER', simulations: [past()], ...over,
})

function renderPage() {
  renderWithQuery(
    <MemoryRouter initialEntries={['/simulare']}>
      <Routes>
        <Route path="/simulare" element={<SimulationIntroPage />} />
        <Route path="/quizzes/:id/take" element={<p>pagina testului</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SimulationIntroPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('shows the rules and the past simulations, and starts a new one', async () => {
    api.getSimulationHistory.mockResolvedValue(history())
    api.startSimulation.mockResolvedValue({ attemptId: 8, quizId: 4, resumed: false })
    renderPage()

    expect(await screen.findByText('Poți face 2 pe săptămână. Îți mai rămân 1.')).toBeInTheDocument()
    expect(screen.getByTestId('simulation-list')).toHaveTextContent('Nota 8,20')
    expect(screen.getByRole('link', { name: 'Raportul' })).toHaveAttribute('href', '/simulare/7/raport')
    await userEvent.click(screen.getByRole('button', { name: 'Încep simularea' }))
    expect(await screen.findByText('pagina testului')).toBeInTheDocument()
  })

  it('offers to continue the one in progress, even with none left this week', async () => {
    api.getSimulationHistory.mockResolvedValue(history({ leftThisWeek: 0, simulations: [past({ status: 'IN_PROGRESS', grade: null })] }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Continuă simularea' })).toBeEnabled()
  })

  it('with none left this week, says to come back on Monday', async () => {
    api.getSimulationHistory.mockResolvedValue(history({ leftThisWeek: 0, simulations: [] }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Încep simularea' })).toBeDisabled()
    expect(screen.getByText(/Revino luni/)).toBeInTheDocument()
    expect(screen.getByText('Încă nicio simulare.')).toBeInTheDocument()
  })

  it('shows why a start failed and lets the student try again', async () => {
    api.getSimulationHistory.mockResolvedValue(history())
    api.startSimulation.mockRejectedValue(new ApiError(409, 'Banca nu are destule întrebări.'))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Încep simularea' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Banca nu are destule întrebări.')
    expect(screen.getByRole('button', { name: 'Încep simularea' })).toBeEnabled()
  })

  it('shows the error when the history does not load', async () => {
    api.getSimulationHistory.mockRejectedValue(new ApiError(500, 'Simulările nu s-au încărcat.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Simulările nu s-au încărcat.')
  })
})
