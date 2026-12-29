import { screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ getDifferentiatedLevels: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { DifferentiatedLevelsPage } from '@/pages/DifferentiatedLevelsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const student = (over: object) => ({ studentId: 1, name: 'Ana', assignmentId: 1, quizId: 5, overridden: false, handedIn: false, percent: null, suggestUp: false, ...over })

const renderPage = () => renderWithQuery(
  <MemoryRouter initialEntries={['/admin/teme-diferentiate/3']}>
    <Routes><Route path="/admin/teme-diferentiate/:id" element={<DifferentiatedLevelsPage />} /></Routes>
  </MemoryRouter>,
)

describe('DifferentiatedLevelsPage', () => {
  afterEach(() => vi.resetAllMocks())

  it('tells a paper not handed in from one waiting to be graded, and marks a student the teacher moved', async () => {
    api.getDifferentiatedLevels.mockResolvedValue({
      id: 3, title: 'Temă pe A2', className: '8A', dueAt: '2026-12-10T18:00:00Z', questionCount: 8, chapters: ['A2', 'G1'],
      levels: [{ level: 2, average: null, students: [
        student({ studentId: 1, name: 'Ana', overridden: true }),
        student({ studentId: 2, name: 'Dan', handedIn: true }),
      ] }],
    })
    renderPage()
    const level = await screen.findByTestId('level-2')
    expect(level).toHaveTextContent('încă nicio lucrare notată')
    expect(within(level).getByText('nepredată')).toBeInTheDocument()
    expect(within(level).getByText('de corectat')).toBeInTheDocument()
    expect(within(level).getByText('(mutat de tine)')).toBeInTheDocument()
    expect(screen.getByText(/8A · 8 întrebări de elev · termen .* · A2, G1/)).toBeInTheDocument()
  })

  it('a failed load shows the error, not a half page', async () => {
    api.getDifferentiatedLevels.mockRejectedValue(new ApiError(404, ''))
    renderPage()
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
    expect(screen.queryByTestId('level-1')).toBeNull()
  })
})
