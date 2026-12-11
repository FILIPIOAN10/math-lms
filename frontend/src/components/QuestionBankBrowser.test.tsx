import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { QuestionBankBrowser } from '@/components/QuestionBankBrowser'
import type { BankItem, BankPage } from '@/lib/api'

const item = (over: Partial<BankItem>): BankItem => ({
  itemId: 1, quizId: 7, quizTitle: 'Fracții', template: false, statement: 'Cât face 2+2?', type: 'SINGLE_CHOICE', points: 2,
  enChapterCode: 'A3', enChapterTitle: 'Fracții', successPercent: 60, answers: 12, difficulty: 'MEDIUM',
  difficultyOverridden: false, lastAnsweredAt: null, ...over,
})
const pageOf = (items: BankItem[]): BankPage => ({ items, total: items.length, page: 0, pageSize: 20 })

function Harness(props: Partial<Parameters<typeof QuestionBankBrowser>[0]>) {
  const [selected, setSelected] = useState<number[]>([])
  return (
    <MemoryRouter>
      <QuestionBankBrowser selected={selected} onSelectedChange={setSelected} listEnChapters={() => Promise.resolve([])}
        setItemDifficulty={vi.fn()} {...props} />
      <output data-testid="selected">{selected.join(',')}</output>
    </MemoryRouter>
  )
}

describe('QuestionBankBrowser', () => {
  it('shows each question with its rate and difficulty, and ticks them', async () => {
    const search = vi.fn().mockResolvedValue(pageOf([item({}), item({ itemId: 2, statement: 'Aria', successPercent: null, answers: 0, difficulty: 'NEW' })]))
    renderWithQuery(<Harness searchQuestionBank={search} />)

    expect(await screen.findByText('60% din 12 răspunsuri')).toBeInTheDocument()
    expect(screen.getByText('niciun răspuns încă')).toBeInTheDocument()
    expect(within(screen.getByTestId('bank-items')).getByText('nouă')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('checkbox', { name: /Bifează întrebarea/ })[1])
    expect(screen.getByTestId('selected')).toHaveTextContent('2')
  })

  it('ticks every question on the page with "Selectează toate", and clears them again', async () => {
    const search = vi.fn().mockResolvedValue(pageOf([item({}), item({ itemId: 2, statement: 'Aria' })]))
    renderWithQuery(<Harness searchQuestionBank={search} />)
    await screen.findByText('Aria')

    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    expect(screen.getByTestId('selected')).toHaveTextContent('1,2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Selectează toate' }))
    expect(screen.getByTestId('selected')).toHaveTextContent('')
  })

  it('asks the server again when told the list changed', async () => {
    const search = vi.fn().mockResolvedValue(pageOf([item({})]))
    const { rerender } = renderWithQuery(<Harness searchQuestionBank={search} reloadKey={0} />)
    await screen.findByText('Cât face 2+2?')
    rerender(<Harness searchQuestionBank={search} reloadKey={1} />)
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2))
  })

  it('asks the server again with the filters chosen', async () => {
    const search = vi.fn().mockResolvedValue(pageOf([]))
    renderWithQuery(<Harness searchQuestionBank={search} />)
    await screen.findByText('Nicio întrebare găsită')

    await userEvent.selectOptions(screen.getByLabelText('Rata de reușită'), '40')
    await userEvent.click(screen.getByLabelText('Doar nefolosite încă'))
    await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ maxSuccess: 40, unused: true, page: 0 })))
  })

  it('the teacher can overrule the difficulty', async () => {
    const setDifficulty = vi.fn().mockResolvedValue(undefined)
    renderWithQuery(<Harness searchQuestionBank={vi.fn().mockResolvedValue(pageOf([item({})]))} setItemDifficulty={setDifficulty} />)
    await userEvent.selectOptions(await screen.findByLabelText('Dificultatea întrebării din „Fracții”'), 'HARD')
    expect(setDifficulty).toHaveBeenCalledWith(1, 'HARD')
  })
})
