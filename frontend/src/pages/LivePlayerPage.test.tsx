import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveJoinPage, LivePlayerPage } from '@/pages/LivePlayerPage'
import { ApiError, type LiveStudentState } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getLiveStudentState: vi.fn(), answerLive: vi.fn(), joinLive: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
// No server events in a test: the page only reloads its state when told to.
vi.mock('@/lib/liveEvents', () => ({ followLive: () => () => undefined }))

const question = {
  id: 5, type: 'SINGLE_CHOICE' as const, statement: 'Cât face 2 + 2?', imageKey: null,
  options: [{ id: 51, letter: 'A', text: '3' }, { id: 52, letter: 'B', text: '4' }],
}
const state = (over: Partial<LiveStudentState> = {}): LiveStudentState => ({
  sessionId: 9, quizTitle: 'Calcul rapid', phase: 'QUESTION', index: 0, total: 3, question,
  deadline: Date.now() + 60_000, needsHelp: false, ...over,
})

function renderPlayer() {
  render(
    <MemoryRouter initialEntries={['/live/9']}>
      <Routes><Route path="/live/:sessionId" element={<LivePlayerPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('LivePlayerPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('waits in the lobby', async () => {
    api.getLiveStudentState.mockResolvedValue(state({ phase: 'LOBBY', question: undefined, deadline: undefined }))
    renderPlayer()
    expect(await screen.findByText('Ai intrat. Așteaptă prima întrebare…')).toBeInTheDocument()
  })

  it('sends the tapped option once and says it was sent', async () => {
    api.getLiveStudentState.mockResolvedValueOnce(state()).mockResolvedValue(state({ myAnswer: { optionId: 52 } }))
    api.answerLive.mockResolvedValue(undefined)
    renderPlayer()

    expect(await screen.findByText(/întrebarea 1 din 3/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'B 4' }))
    expect(api.answerLive).toHaveBeenCalledWith(9, { itemId: 5, optionId: 52 })
    expect(await screen.findByTestId('live-feedback')).toHaveTextContent('Răspuns trimis ✓')
    expect(screen.getByRole('button', { name: 'A 3' })).toBeDisabled()
  })

  it('after the reveal says what the right answer was', async () => {
    api.getLiveStudentState.mockResolvedValue(state({ phase: 'REVEAL', myAnswer: { optionId: 51, correct: false }, correctOptionId: 52 }))
    renderPlayer()
    expect(await screen.findByTestId('live-feedback')).toHaveTextContent('Răspunsul corect era B.')
  })

  it('with the results says when the next question comes', async () => {
    api.getLiveStudentState.mockResolvedValue(state({
      phase: 'REVEAL', myAnswer: { optionId: 52, correct: true }, correctOptionId: 52, nextAt: Date.now() + 4_200,
    }))
    renderPlayer()
    expect(await screen.findByTestId('live-feedback')).toHaveTextContent('Corect!')
    expect(screen.getByTestId('live-next')).toHaveTextContent('Următoarea întrebare în 5 s')
  })

  it('a session that does not load offers to type the code again', async () => {
    api.getLiveStudentState.mockRejectedValue(new ApiError(403, 'Nu ești în această sesiune.'))
    renderPlayer()
    expect(await screen.findByText('Nu ești în această sesiune.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Introdu codul din nou' })).toHaveAttribute('href', '/live')
  })
})

describe('LiveJoinPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  function renderJoin(url = '/live') {
    render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/live" element={<LiveJoinPage />} />
          <Route path="/live/:sessionId" element={<p>sesiunea</p>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('takes the code from the QR link and joins', async () => {
    api.joinLive.mockResolvedValue({ sessionId: 9 })
    renderJoin('/live?cod=123456')
    expect(screen.getByLabelText('Codul de pe tablă')).toHaveValue('123456')
    await userEvent.click(screen.getByRole('button', { name: 'Intră' }))
    expect(api.joinLive).toHaveBeenCalledWith('123456')
    expect(await screen.findByText('sesiunea')).toBeInTheDocument()
  })

  it('says the code is wrong on a 404', async () => {
    api.joinLive.mockRejectedValue(new ApiError(404, 'Sesiunea nu există.'))
    renderJoin()
    await userEvent.type(screen.getByLabelText('Codul de pe tablă'), '999999')
    await userEvent.click(screen.getByRole('button', { name: 'Intră' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cod greșit sau sesiune a altei clase.')
  })
})
