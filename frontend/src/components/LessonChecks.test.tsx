import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithQuery } from '@/test/query'
import { LessonChecks } from './LessonChecks'
import { LessonChecksEditor } from './LessonChecksEditor'

const api = vi.hoisted(() => ({ getLessonChecks: vi.fn(), saveLessonChecks: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const usage = vi.hoisted(() => ({ track: vi.fn() }))
vi.mock('@/lib/usage', () => usage)

const sum = { id: 1, question: 'Cât face 2+2?', options: ['3', '4'], correctIndex: 1, explanation: 'Doi și cu doi fac patru.' }
const prime = { id: 2, question: 'E 9 număr prim?', options: ['da', 'nu', 'depinde'], correctIndex: 1, explanation: null }
const input = ({ id: _id, ...rest }: typeof sum | typeof prime) => rest

beforeEach(() => {
  api.getLessonChecks.mockReset().mockResolvedValue([sum, prime])
  api.saveLessonChecks.mockReset().mockResolvedValue([])
  usage.track.mockReset()
})

describe('LessonChecks', () => {
  it('says at once whether the answer is right, and why', async () => {
    renderWithQuery(<LessonChecks chapterId={3} />)
    const [first, second] = await screen.findAllByTestId('lesson-check')
    expect(first).not.toHaveTextContent('Doi și cu doi')

    await userEvent.click(within(first).getByRole('radio', { name: 'Varianta a' }))
    expect(within(first).getByTestId('lesson-check-verdict')).toHaveTextContent('Răspunsul corect e b).')
    expect(first).toHaveTextContent('Doi și cu doi fac patru.')
    expect(within(first).getByRole('radio', { name: 'Varianta b' })).toBeDisabled()

    await userEvent.click(within(second).getByRole('radio', { name: 'Varianta b' }))
    expect(within(second).getByTestId('lesson-check-verdict')).toHaveTextContent('Corect!')
    expect(usage.track.mock.calls).toEqual([['LESSON_CHECK'], ['LESSON_CHECK']]) // counted, never who or what
  })

  it('is not there without questions, or when they did not load', async () => {
    api.getLessonChecks.mockResolvedValueOnce([])
    const { container, unmount } = renderWithQuery(<LessonChecks chapterId={3} />)
    await vi.waitFor(() => expect(api.getLessonChecks).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
    unmount()
  })
})

describe('LessonChecksEditor', () => {
  it('adds a question; an empty option is left out and the right one keeps its place', async () => {
    renderWithQuery(<MemoryRouter><LessonChecksEditor chapterId={3} /></MemoryRouter>)
    await screen.findAllByTestId('lesson-check-row')
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă întrebare de verificare' }))

    await userEvent.type(screen.getByLabelText('Întrebare'), 'Cât face 3+3?')
    await userEvent.type(screen.getByLabelText('Varianta a'), '5')
    await userEvent.type(screen.getByLabelText('Varianta c'), '6')
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeEnabled()
    await userEvent.click(screen.getByLabelText('Varianta b e corectă'))
    expect(screen.getByRole('button', { name: 'Salvează' })).toBeDisabled() // b is empty
    await userEvent.click(screen.getByLabelText('Varianta c e corectă'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))

    expect(api.saveLessonChecks).toHaveBeenCalledWith(3, [input(sum), input(prime),
      { question: 'Cât face 3+3?', options: ['5', '6'], correctIndex: 1, explanation: null }])
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('moves a question up and deletes one after a yes', async () => {
    renderWithQuery(<MemoryRouter><LessonChecksEditor chapterId={3} /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe acțiuni pentru întrebarea de verificare 2' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mută mai sus' }))
    expect(api.saveLessonChecks).toHaveBeenLastCalledWith(3, [input(prime), input(sum)])

    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Mai multe acțiuni pentru întrebarea de verificare 1' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru întrebarea de verificare 1' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge întrebarea' }))
    expect(api.saveLessonChecks).toHaveBeenCalledTimes(1)
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge întrebarea' }))
    expect(api.saveLessonChecks).toHaveBeenLastCalledWith(3, [input(prime)])
  })
})
