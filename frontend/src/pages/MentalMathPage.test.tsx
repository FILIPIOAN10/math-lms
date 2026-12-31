import { act, fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MentalMathPage } from '@/pages/MentalMathPage'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ getMentalMath: vi.fn(), sendMentalMath: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
// Every sum is 6·7 or 6·8, in turn.
const sums = vi.hoisted(() => ({ n: 0 }))
vi.mock('@/lib/mentalMath', async (original) => ({
  ...(await original<typeof import('@/lib/mentalMath')>()),
  nextSum: () => (sums.n++ % 2 === 0 ? { text: '6 · 7', answer: { top: 42, bottom: 1 } } : { text: '6 · 8', answer: { top: 48, bottom: 1 } }),
}))
const clock = vi.hoisted(() => ({ now: 0 }))
vi.mock('@/lib/countdown', async (original) => ({ ...(await original<typeof import('@/lib/countdown')>()), elapsedClock: () => clock.now }))

const box = () => screen.getByLabelText('Rezultatul')
function answer(text: string) {
  fireEvent.change(box(), { target: { value: text } })
  fireEvent.keyDown(box(), { key: 'Enter' })
}
/** The minute runs out. */
function timeUp() {
  clock.now += 60_000
  act(() => void vi.advanceTimersByTime(250))
}
async function start() {
  renderWithQuery(<MemoryRouter><MentalMathPage /></MemoryRouter>)
  await screen.findByText(/^Record: 2, pe/)
  fireEvent.click(screen.getByRole('button', { name: /Înmulțiri/ }))
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval'] })
  sums.n = 0
  clock.now = 0
  api.getMentalMath.mockReset().mockResolvedValue([{ level: 'MULTIPLICATION', best: 2, playedOn: '2026-12-20' }])
  api.sendMentalMath.mockReset().mockResolvedValue([{ level: 'MULTIPLICATION', best: 3, playedOn: '2026-12-31' }])
})
afterEach(() => vi.useRealTimers())

describe('MentalMathPage', () => {
  it('counts the right answers of one minute and says it is a record', async () => {
    await start()
    expect(screen.getByTestId('mental-math-sum')).toHaveTextContent('6 · 7')
    expect(box()).toHaveFocus()
    answer('42')
    expect(screen.getByTestId('mental-math-score')).toHaveTextContent('1')
    expect(box()).toHaveValue('')
    answer('49')
    expect(screen.getByRole('status')).toHaveTextContent('Nu: 6 · 8 = 48')
    answer('42')
    answer('48')
    timeUp()

    expect(screen.getByTestId('mental-math-result')).toHaveTextContent('3 răspunsuri corecte')
    expect(screen.getByTestId('mental-math-result')).toHaveTextContent('Record nou!')
    await vi.waitFor(() => expect(api.sendMentalMath.mock.calls).toEqual([['MULTIPLICATION', 3]]))

    fireEvent.click(screen.getByRole('button', { name: 'Alt nivel' }))
    expect(await screen.findByText(/^Record: 3, pe/)).toBeInTheDocument()
  })

  it('ignores Enter on an empty box or on words, and passes over a sum', async () => {
    await start()
    answer('')
    answer('abc')
    expect(screen.getByTestId('mental-math-sum')).toHaveTextContent('6 · 7')
    fireEvent.click(screen.getByRole('button', { name: 'Sari peste' }))
    expect(screen.getByTestId('mental-math-sum')).toHaveTextContent('6 · 8')
    expect(screen.getByTestId('mental-math-score')).toHaveTextContent('0')
  })

  it('says when the score was not saved, and starts another minute from zero', async () => {
    api.sendMentalMath.mockRejectedValue(new TypeError('offline'))
    await start()
    answer('42')
    timeUp()
    expect(await screen.findByText(/nu s-a putut salva/)).toBeInTheDocument()
    expect(screen.getByTestId('mental-math-result')).toHaveTextContent('Recordul tău: 2.')
    fireEvent.click(screen.getByRole('button', { name: 'Încă un minut' }))
    expect(screen.getByRole('timer')).toHaveTextContent('1:00')
    expect(screen.getByTestId('mental-math-score')).toHaveTextContent('0')
  })

  it('leaves without saving anything', async () => {
    await start()
    answer('42')
    fireEvent.click(screen.getByRole('button', { name: 'Oprește' }))
    expect(screen.getByRole('button', { name: /Puteri/ })).toBeInTheDocument()
    expect(api.sendMentalMath).not.toHaveBeenCalled()
  })
})
