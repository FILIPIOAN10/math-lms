import { screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormulaStarProvider } from '@/components/formulas/FormulaCard'
import { MarkdownText } from '@/components/MarkdownText'
import { FormulaDrillPage } from '@/pages/FormulaDrillPage'
import { FormulaSheetPage } from '@/pages/FormulaSheetPage'
import type { FormulaEntry } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  getFormulaSheet: vi.fn(),
  addFormula: vi.fn(),
  removeFormula: vi.fn(),
  orderFormulas: vi.fn(),
  saveFormulaNote: vi.fn(),
  copyClassFormulas: vi.fn(),
  getFormulaDrill: vi.fn(),
  answerFormulaDrill: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const entry = (over: Partial<FormulaEntry> = {}): FormulaEntry => ({
  id: 1, formulaId: 7, slug: 'pitagora', chapterId: 3, chapterCode: 'G3', chapterTitle: 'Triunghiul',
  name: 'Teorema lui Pitagora', latex: '$a^2+b^2=c^2$', note: null, position: 0, box: 1, dueOn: null, own: false, ...over,
})

describe('Fișa de formule', () => {
  beforeEach(() => vi.clearAllMocks())

  it('a lesson formula gets ☆ for a student and saves it', async () => {
    api.getFormulaSheet.mockResolvedValue({ entries: [], dueToday: 0, classSheet: 0 })
    api.addFormula.mockResolvedValue(entry())
    renderWithQuery(
      <FormulaStarProvider chapterId={3}>
        <MarkdownText>{'Text.\n:::formula id=pitagora name="Teorema lui Pitagora"\n$a^2+b^2=c^2$\n:::'}</MarkdownText>
      </FormulaStarProvider>,
    )
    await userEvent.click(await screen.findByRole('button', { name: /Pune în fișa mea/ }))
    expect(api.addFormula).toHaveBeenCalledWith({ chapterId: 3, slug: 'pitagora' })
    expect(await screen.findByRole('button', { name: /În fișa mea/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('without a sheet (a parent) the formula shows without ☆', async () => {
    api.getFormulaSheet.mockRejectedValue(new Error('403'))
    renderWithQuery(
      <FormulaStarProvider chapterId={3}>
        <MarkdownText>{':::formula id=pitagora name="Teorema lui Pitagora"\n$a^2+b^2=c^2$\n:::'}</MarkdownText>
      </FormulaStarProvider>,
    )
    expect(await screen.findByTestId('formula-card')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('the sheet groups by chapter and writes an own formula', async () => {
    api.getFormulaSheet.mockResolvedValue({
      entries: [entry(), entry({ id: 2, formulaId: null, own: true, slug: null, chapterId: null, chapterCode: null, chapterTitle: null, name: 'Aria cercului', latex: '$\\pi r^2$' })],
      dueToday: 2, classSheet: 0,
    })
    api.addFormula.mockResolvedValue(entry({ id: 3 }))
    renderWithQuery(<MemoryRouter><FormulaSheetPage /></MemoryRouter>)
    expect(await screen.findByText('G3 · Triunghiul')).toBeInTheDocument()
    expect(screen.getByText('Altele')).toBeInTheDocument()
    expect(screen.getByTestId('formula-drill-link')).toHaveTextContent('Repetă (2)')
    await userEvent.click(screen.getByRole('button', { name: 'Scrie o formulă' }))
    await userEvent.type(screen.getByLabelText('Numele formulei'), 'Aria pătratului')
    await userEvent.type(screen.getByLabelText('Formula'), 'A = l^2')
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))
    expect(api.addFormula).toHaveBeenCalledWith({ name: 'Aria pătratului', latex: '$A = l^2$' })
  })

  it('„Repetă” shows the name, then the formula, and moves on after „Știu”', async () => {
    api.getFormulaDrill.mockResolvedValue([entry(), entry({ id: 2, name: 'Aria trapezului' })])
    api.answerFormulaDrill.mockResolvedValue(entry())
    renderWithQuery(<MemoryRouter><FormulaDrillPage /></MemoryRouter>)
    expect(await screen.findByText('Teorema lui Pitagora')).toBeInTheDocument()
    expect(screen.getByText('2 rămase azi')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Arată formula' }))
    await userEvent.click(screen.getByRole('button', { name: 'Știu' }))
    expect(api.answerFormulaDrill).toHaveBeenCalledWith(1, true)
    expect(await screen.findByText('Aria trapezului')).toBeInTheDocument()
  })
})
