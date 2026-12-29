import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SimulationSelfGradePage } from '@/pages/SimulationSelfGradePage'
import { ApiError, type SelfGradeSheet } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getSelfGradeSheet: vi.fn(), submitSelfGrade: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const sheet = (): SelfGradeSheet => ({
  attemptId: 7,
  items: [
    { itemId: 1, number: 'III.1', statement: 'Calculați aria.', points: 2, solution: 'A = 12', parts: [], photoIds: [5] },
    {
      itemId: 2, number: 'III.2', statement: 'Rezolvați.', points: 5, solution: null, photoIds: [],
      parts: [
        { partId: 21, label: 'a', statement: null, points: 2, solution: 'x = 3' },
        { partId: 22, label: 'b', statement: null, points: 3, solution: 'y = 1' },
      ],
    },
  ],
})

function renderPage() {
  renderWithQuery(
    <MemoryRouter initialEntries={['/simulare/7/autoevaluare']}>
      <Routes>
        <Route path="/simulare/:attemptId/autoevaluare" element={<SimulationSelfGradePage />} />
        <Route path="/simulare/:attemptId/raport" element={<p>raportul</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SimulationSelfGradePage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('shows each problem with its barem; saving waits until every problem has its points', async () => {
    api.getSelfGradeSheet.mockResolvedValue(sheet())
    api.submitSelfGrade.mockResolvedValue({})
    renderPage()

    expect(await screen.findAllByTestId('self-grade-item')).toHaveLength(2)
    expect(screen.getByText('Vezi rezolvarea ta (1 pagină)')).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Salvează corectura' })
    expect(save).toBeDisabled()

    const pick = (group: string, points: string) =>
      userEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name: points }))
    await pick('Punctele la problema III.1', '2')
    await pick('Punctele la a)', '1')
    expect(save).toBeDisabled()
    await pick('Punctele la b)', '3')
    await userEvent.click(save)

    expect(api.submitSelfGrade).toHaveBeenCalledWith(7, { itemPoints: { 1: 2 }, partPoints: { 21: 1, 22: 3 } })
    expect(await screen.findByText('raportul')).toBeInTheDocument()
  })

  it('shows the error when the sheet does not load', async () => {
    api.getSelfGradeSheet.mockRejectedValue(new ApiError(409, 'Simularea nu e încă predată.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Simularea nu e încă predată.')
  })
})
