import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PaperUploadPage } from '@/pages/PaperUploadPage'
import { ApiError, type PaperAttempt } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  openPaperAttempt: vi.fn(), saveQuizAnswer: vi.fn(), submitQuizAttempt: vi.fn(), uploadQuizPhoto: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const paper = (over: Partial<PaperAttempt> = {}): PaperAttempt => ({
  attemptId: 11, quizId: 3, quizTitle: 'Test fracții', letter: 'B', status: 'IN_PROGRESS', uploadUntil: null,
  photoItemId: 40, photoIds: [], studentName: 'Ana',
  choices: [{ itemId: 1, number: 1, statement: '1/2 + 1/2', options: [{ id: 5, letter: 'a', text: '1' }], selectedOptionId: null }],
  ...over,
})

function renderPage(url = '/p/tok123/b') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/p/:token/:letter" element={<PaperUploadPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('PaperUploadPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('opens the paper of the QR code at its variant (letter in capitals) with the grile to tick', async () => {
    api.openPaperAttempt.mockResolvedValue(paper())
    renderPage()

    expect(await screen.findByTestId('paper-title')).toHaveTextContent('Test fracții · Varianta B')
    expect(api.openPaperAttempt).toHaveBeenCalledWith('tok123', 'B')
    expect(screen.getByTestId('paper-choice')).toBeInTheDocument()
  })

  it('says a paper already handed in is with the teacher', async () => {
    api.openPaperAttempt.mockResolvedValue(paper({ status: 'SUBMITTED' }))
    renderPage()
    expect(await screen.findByTestId('paper-done')).toBeInTheDocument()
  })

  it('a code that matches no test of the class says so, not "error"', async () => {
    api.openPaperAttempt.mockRejectedValue(new ApiError(404, 'No print'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Codul nu se potrivește cu un test al clasei tale.')
    expect(screen.queryByTestId('error-state')).not.toBeInTheDocument()
  })

  it('any other failure shows the error state', async () => {
    api.openPaperAttempt.mockRejectedValue(new ApiError(500, 'Serverul a dat o eroare.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
  })
})
