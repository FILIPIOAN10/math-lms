import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DailyProblem } from '@/components/DailyProblem'
import { ApiError, type DailyProblem as Problem } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ finishDailyProblem: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const problem = (over: Partial<Problem> = {}): Problem => ({
  id: 7, itemId: null, again: false,
  chapter: { id: 3, code: 'A11', title: 'Procente', ready: true, revisionTopic: null },
  statement: 'Un preț de 200 lei crește cu 10%.', image: null, points: null, solution: 'Calculăm procentul.',
  parts: [
    { label: 'a', points: null, statement: 'Aflați creșterea.', solution: 'Răspuns: 20 lei' },
    { label: 'b', points: null, statement: 'Aflați prețul nou.', solution: '200 + 20 = 220\nRăspuns: 220 lei' },
  ],
  hints: [], ...over,
})
const onDone = vi.fn()

function show(over: Partial<Problem> = {}) {
  return renderWithQuery(<MemoryRouter><DailyProblem problem={problem(over)} onDone={onDone} /></MemoryRouter>)
}
const button = (name: string) => screen.getByRole('button', { name })
const press = (name: string) => userEvent.click(button(name))

describe('DailyProblem', () => {
  beforeEach(() => {
    api.finishDailyProblem.mockReset().mockResolvedValue(undefined)
    onDone.mockReset()
  })

  it('shows the problem with its requirements, and neither the barem nor the chapter until asked', async () => {
    show()

    expect(screen.getByRole('heading', { name: 'Problema zilei' })).toBeInTheDocument()
    expect(screen.getByText('Un preț de 200 lei crește cu 10%.')).toBeInTheDocument()
    expect(screen.getByText('Aflați prețul nou.')).toBeInTheDocument()
    expect(screen.queryByText('Răspuns: 20 lei')).not.toBeInTheDocument()
    expect(screen.queryByText('A11 Procente')).not.toBeInTheDocument()

    await press('Arată baremul')

    expect(screen.getByRole('heading', { name: 'Baremul' })).toHaveFocus()
    expect(screen.getByText('A11 Procente')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Cerința b)' })).getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getAllByRole('checkbox')).toHaveLength(4) // the shared step, one at a), two at b)
  })

  it('with some of the steps: says how many, that it comes back, and where the lesson is', async () => {
    show()
    await press('Arată baremul')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Calculăm procentul.' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Răspuns: 20 lei' }))
    await press('Gata, am 2 din 4 pași')

    expect(api.finishDailyProblem).toHaveBeenCalledWith(7, 'PARTIAL')
    expect(await screen.findByTestId('daily-problem-result'))
      .toHaveTextContent('Ai 2 din 4 pași. Problema revine peste o săptămână.')
    expect(screen.getByRole('link', { name: /Vezi lecția: A11 Procente/ })).toHaveAttribute('target', '_blank')
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('checkbox').every((box) => (box as HTMLInputElement).disabled)).toBe(true)
    expect(screen.queryByRole('button', { name: /Gata|Bifează/ })).not.toBeInTheDocument()
  })

  it('with all of them it is done, with none it did not work out', async () => {
    const first = show()
    await press('Arată baremul')
    await press('Bifează tot')
    await press('Gata, mi-a ieșit toată')
    expect(api.finishDailyProblem).toHaveBeenLastCalledWith(7, 'CORRECT')
    expect(await screen.findByTestId('daily-problem-result')).toHaveTextContent('Bravo, ai toți pașii!')
    expect(screen.queryByTestId('revision-note')).not.toBeInTheDocument()
    first.unmount()

    show()
    await press('Arată baremul')
    await press('Nu mi-a ieșit')
    expect(api.finishDailyProblem).toHaveBeenLastCalledWith(7, 'WRONG')
    expect(await screen.findByTestId('daily-problem-result'))
      .toHaveTextContent('Nu-i nimic. Problema revine peste o săptămână.')
  })

  it('counts points where the barem gives them to each step', async () => {
    show({ itemId: 12, points: 5, parts: [], solution: '$x + 1 = 3$ (2p); $x = 2$ (3p)', hints: ['Mută 1.'], again: true })

    expect(screen.getByText('Ai mai întâlnit-o și nu ți-a ieșit toată. Încearc-o din nou!')).toBeInTheDocument()
    await press('Arată un indiciu')
    expect(screen.getByText('Mută 1.')).toBeInTheDocument()
    await press('Arată baremul')
    await userEvent.click(screen.getAllByRole('checkbox')[1])
    expect(button('Gata, am 3 p din 5')).toBeInTheDocument()
  })

  it('takes the drawing from the collection or from the question', () => {
    const collection = show({ image: 'cub.png' })
    expect(screen.getByAltText('Desenul problemei')).toHaveAttribute('src', '/api/quiz/daily-problem/7/image?v=cub.png')
    collection.unmount()

    show({ itemId: 12, image: 'v1' })
    expect(screen.getByAltText('Figura întrebării')).toHaveAttribute('src', '/api/quiz/items/12/image?v=v1')
  })

  it('a refused answer keeps the ticks and says why', async () => {
    api.finishDailyProblem.mockRejectedValue(new ApiError(409, 'Ai spus deja cum ți-a ieșit problema de azi.'))
    show()
    await press('Arată baremul')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Răspuns: 20 lei' }))
    await press('Gata, am 1 din 4 pași')

    expect(await screen.findByRole('alert')).toHaveTextContent('Ai spus deja cum ți-a ieșit problema de azi.')
    expect(screen.getByRole('checkbox', { name: 'Răspuns: 20 lei' })).toBeChecked()
    expect(onDone).not.toHaveBeenCalled()
  })
})
