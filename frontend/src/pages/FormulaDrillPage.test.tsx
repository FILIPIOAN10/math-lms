import { screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormulaDrillPage } from '@/pages/FormulaDrillPage'
import { ApiError, type FormulaEntry } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getFormulaDrill: vi.fn(), answerFormulaDrill: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const card = (id: number, name: string, over: Partial<FormulaEntry> = {}): FormulaEntry => ({
  id, formulaId: null, slug: null, chapterId: 1, chapterCode: 'A3', chapterTitle: 'Procente', name, latex: 'p = a / 100',
  note: null, position: id, box: 1, dueOn: null, own: false, ...over,
})

function renderPage() {
  renderWithQuery(<MemoryRouter><FormulaDrillPage /></MemoryRouter>)
}

describe('FormulaDrillPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('shows the name first, the formula on "Arată formula", and moves on after "Știu"', async () => {
    api.getFormulaDrill.mockResolvedValue([card(1, 'Procent dintr-un număr'), card(2, 'Aria pătratului')])
    api.answerFormulaDrill.mockResolvedValue(card(1, 'Procent dintr-un număr'))
    renderPage()

    expect(await screen.findByText('Procent dintr-un număr')).toBeInTheDocument()
    expect(screen.getByText('2 rămase azi')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Știu' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Arată formula' }))
    await userEvent.click(screen.getByRole('button', { name: 'Știu' }))

    expect(api.answerFormulaDrill).toHaveBeenCalledWith(1, true)
    expect(await screen.findByText('Aria pătratului')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Arată formula' })).toBeInTheDocument() // the next card starts face down
  })

  it('says "Gata pe azi!" when nothing is due', async () => {
    api.getFormulaDrill.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('Gata pe azi!')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Înapoi la fișă' })).toHaveAttribute('href', '/fisa-formule')
  })

  it('shows the error when the cards do not load', async () => {
    api.getFormulaDrill.mockRejectedValue(new ApiError(500, 'Fișa nu s-a putut încărca.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Fișa nu s-a putut încărca.')
  })
})
