import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LivePresenterPage } from '@/pages/LivePresenterPage'
import { ApiError, type LiveReport, type LiveTeacherState } from '@/lib/api'
import { formatCode } from '@/lib/live'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getLiveTeacherState: vi.fn(), getLiveReport: vi.fn(), liveAction: vi.fn(), endLive: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
vi.mock('@/lib/liveEvents', () => ({ followLive: () => () => undefined }))
vi.mock('qrcode', () => ({ default: { toDataURL: () => Promise.resolve('data:image/png;base64,') } }))

const question = {
  id: 5, type: 'SINGLE_CHOICE' as const, statement: 'Cât face 2 + 2?', imageKey: null,
  options: [{ id: 51, letter: 'A', text: '3' }, { id: 52, letter: 'B', text: '4' }],
}
const state = (over: Partial<LiveTeacherState> = {}): LiveTeacherState => ({
  sessionId: 9, code: '123456', className: '8B', quizTitle: 'Calcul rapid', phase: 'LOBBY', index: 0, total: 3,
  question: null, deadline: null, timerSeconds: null, joined: ['Ana', 'Mihai'], answered: 0, reveal: null, ...over,
})
const report: LiveReport = {
  sessionId: 9, quizTitle: 'Calcul rapid', className: '8B', total: 1,
  questions: [{ itemId: 5, statement: 'Cât face 2 + 2?', answered: 2, correct: 1 }],
  students: [{ studentId: 1, name: 'Ana', answered: 1, correct: 1 }],
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/admin/live/9']}>
      <Routes><Route path="/admin/live/:sessionId" element={<LivePresenterPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('LivePresenterPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('in the lobby shows the code and who joined, and starts the first question', async () => {
    api.getLiveTeacherState.mockResolvedValue(state())
    api.liveAction.mockResolvedValue(state({ phase: 'QUESTION', question }))
    renderPage()

    expect(await screen.findByTestId('live-code')).toHaveTextContent(formatCode('123456'))
    expect(screen.getByTestId('live-joined')).toHaveTextContent('Au intrat: 2')
    await userEvent.click(screen.getByRole('button', { name: 'Prima întrebare (Space)' }))
    expect(api.liveAction).toHaveBeenCalledWith(9, 'next')
    expect(await screen.findByTestId('live-statement')).toHaveTextContent('Cât face 2 + 2?')
  })

  it('leaves the results to the server when the countdown runs out (it waits for a late answer first)', async () => {
    api.getLiveTeacherState.mockResolvedValue(state({ phase: 'QUESTION', question, deadline: Date.now() - 1000, timerSeconds: 20 }))
    renderPage()
    expect(await screen.findByTestId('live-statement')).toHaveTextContent('Cât face 2 + 2?')
    await new Promise((resolve) => setTimeout(resolve, 600)) // a few ticks of the page's clock
    expect(api.liveAction).not.toHaveBeenCalled()
  })

  it('after the reveal says when the next question comes by itself', async () => {
    api.getLiveTeacherState.mockResolvedValue(state({ phase: 'REVEAL', question, nextAt: Date.now() + 2_500 }))
    renderPage()
    expect(await screen.findByTestId('live-next')).toHaveTextContent('Următoarea întrebare în 3 s')
  })

  it('after the reveal shows how the answers split', async () => {
    api.getLiveTeacherState.mockResolvedValue(state({
      phase: 'REVEAL', question, answered: 2,
      reveal: {
        itemId: 5, answered: 2, correct: 1, correctOptionId: 52, correctValue: null, wrongValues: [],
        options: [
          { optionId: 51, letter: 'A', text: '3', count: 1, correct: false },
          { optionId: 52, letter: 'B', text: '4', count: 1, correct: true },
        ],
      },
    }))
    renderPage()
    expect(await screen.findByTestId('live-count-B')).toHaveTextContent('1')
    expect(screen.getByTestId('live-answered')).toHaveTextContent('2/2 au răspuns')
    expect(screen.getByTestId('live-answered')).toHaveTextContent('1 corecte')
  })

  it('an ended session shows the report per question and per student', async () => {
    api.getLiveTeacherState.mockResolvedValue(state({ phase: 'ENDED', code: null }))
    api.getLiveReport.mockResolvedValue(report)
    renderPage()
    expect(await screen.findByText('1/2 corecte')).toBeInTheDocument()
    expect(screen.getByTestId('live-report')).toHaveTextContent('Ana1/1')
  })

  it('shows the error when the session does not load', async () => {
    api.getLiveTeacherState.mockRejectedValue(new ApiError(404, 'Sesiunea nu există.'))
    renderPage()
    expect(await screen.findByText(/nu am găsit|nu există/i)).toBeInTheDocument()
  })
})
