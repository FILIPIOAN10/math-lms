import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminQuestionBankPage } from '@/pages/AdminQuestionBankPage'
import { clearToasts, readToasts } from '@/lib/toast'
import type { BankItem } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  searchQuestionBank: vi.fn(),
  listEnChapters: vi.fn(),
  listQuizzes: vi.fn(),
  deleteQuizItem: vi.fn(),
  restoreQuizItem: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const item = (itemId: number, quizTitle: string, statement: string): BankItem => ({
  itemId, quizId: itemId * 10, quizTitle, template: false, statement, type: 'SINGLE_CHOICE', points: 2,
  enChapterCode: null, enChapterTitle: null, successPercent: null, answers: 0, difficulty: 'NEW',
  difficultyOverridden: false, lastAnsweredAt: null,
})

describe('AdminQuestionBankPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    clearToasts()
    api.searchQuestionBank.mockResolvedValue({ items: [item(1, 'Fracții', 'Cât face 2+2?'), item(2, 'Teza', 'Aria pătratului')], total: 2, page: 0, pageSize: 20 })
    api.listEnChapters.mockResolvedValue([])
    api.listQuizzes.mockResolvedValue([])
    api.restoreQuizItem.mockResolvedValue(undefined)
  })

  it('deletes the ticked questions from their tests after one question, names those refused, and can undo', async () => {
    const { ApiError } = await import('@/lib/api')
    api.deleteQuizItem.mockImplementation(async (id: number) => {
      if (id === 2) throw new ApiError(409, 'Testul a fost dat deja: nu mai poți șterge întrebări.')
    })
    renderWithQuery(<MemoryRouter><AdminQuestionBankPage /></MemoryRouter>)
    await screen.findByText('Aria pătratului')

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    await userEvent.click(screen.getByRole('button', { name: 'Șterge' }))
    const ask = await screen.findByRole('dialog', { name: 'Ștergi 2 întrebări?' })
    expect(ask).toHaveTextContent('din testele în care sunt')
    await userEvent.click(within(ask).getByRole('button', { name: 'Șterge' }))

    await waitFor(() => expect(api.deleteQuizItem).toHaveBeenCalledWith(2))
    expect(api.deleteQuizItem).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/Teza: Testul a fost dat deja/)).toBeInTheDocument()
    await waitFor(() => expect(api.searchQuestionBank).toHaveBeenCalledTimes(2))
    const done = readToasts().find((t) => t.message.includes('O întrebare ștearsă'))
    expect(done?.action?.label).toBe('Anulează')
    done?.action?.onClick()
    await waitFor(() => expect(api.restoreQuizItem).toHaveBeenCalledWith(1))
    expect(api.restoreQuizItem).not.toHaveBeenCalledWith(2)
  })
})
