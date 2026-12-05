import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormulaSheetPage } from '@/pages/FormulaSheetPage'
import { ApiError, type FormulaEntry, type FormulaSheet } from '@/lib/api'

const api = vi.hoisted(() => ({
  getFormulaSheet: vi.fn(), addFormula: vi.fn(), copyClassFormulas: vi.fn(), orderFormulas: vi.fn(),
  removeFormula: vi.fn(), saveFormulaNote: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const entry = (id: number, name: string, over: Partial<FormulaEntry> = {}): FormulaEntry => ({
  id, formulaId: id, slug: null, chapterId: 1, chapterCode: 'G5', chapterTitle: 'Arii', name, latex: '$A = l^2$',
  note: null, position: id, box: 1, dueOn: null, own: false, ...over,
})
const sheet = (over: Partial<FormulaSheet> = {}): FormulaSheet => ({
  entries: [
    entry(1, 'Aria pătratului'),
    entry(2, 'Procent', { chapterId: 2, chapterCode: 'A3', chapterTitle: 'Procente' }),
    entry(3, 'Formula mea', { chapterCode: null, chapterTitle: null, own: true }),
  ],
  dueToday: 2, classSheet: 4, ...over,
})

function renderPage() {
  render(<MemoryRouter><FormulaSheetPage /></MemoryRouter>)
}

describe('FormulaSheetPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })

  it('groups the formulas by EN chapter (algebra first, own ones last) with the drill count', async () => {
    api.getFormulaSheet.mockResolvedValue(sheet())
    renderPage()

    const groups = await screen.findAllByTestId('formula-group')
    expect(groups.map((g) => g.querySelector('h2')?.textContent)).toEqual(['A3 · Procente', 'G5 · Arii', 'Altele'])
    expect(screen.getByTestId('formula-drill-link')).toHaveTextContent('Repetă (2)')
    expect(screen.getByText('· a mea')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiază fișa clasei (4)' })).toBeInTheDocument()
  })

  it('removes a formula and loads the sheet again', async () => {
    api.getFormulaSheet.mockResolvedValueOnce(sheet()).mockResolvedValue(sheet({ entries: [] }))
    api.removeFormula.mockResolvedValue(undefined)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Scoate din fișă: Aria pătratului' }))

    expect(api.removeFormula).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/Fișa e goală/)).toBeInTheDocument()
  })

  it('shows the error when the sheet does not load', async () => {
    api.getFormulaSheet.mockRejectedValue(new ApiError(500, 'Fișa nu s-a încărcat.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Fișa nu s-a încărcat.')
  })
})
