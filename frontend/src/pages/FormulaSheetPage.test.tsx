import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormulaSheetPage } from '@/pages/FormulaSheetPage'
import { ApiError, type FormulaEntry, type FormulaSheet } from '@/lib/api'
import { rememberUser, saveCopy } from '@/lib/offlineStore'
import { queryKeys } from '@/lib/queryKeys'
import { axeAfterEach } from '@/test/axe'
import { fakeIndexedDb } from '@/test/fakeIndexedDb'

axeAfterEach()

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
  renderWithQuery(<MemoryRouter><FormulaSheetPage /></MemoryRouter>)
}

describe('FormulaSheetPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('groups the formulas by EN chapter (algebra first, own ones last) with the drill count', async () => {
    api.getFormulaSheet.mockResolvedValue(sheet())
    renderPage()

    const groups = await screen.findAllByTestId('formula-group')
    expect(groups.map((g) => g.querySelector('h2')?.textContent)).toEqual(['A3 · Procente', 'G5 · Arii', 'Altele'])
    expect(screen.getByTestId('formula-drill-link')).toHaveTextContent('Repetă (2)')
    expect(screen.getByText('· a mea')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiază fișa clasei (4)' })).toBeInTheDocument()
  })

  it('without internet shows the kept sheet, says from when, and nothing that saves can be pressed', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb().factory)
    rememberUser({ email: 'ana@x.ro', fullName: 'Ana', role: 'STUDENT', status: 'ACTIVE' })
    await saveCopy(JSON.stringify(queryKeys.formulas.sheet()), sheet())
    api.getFormulaSheet.mockRejectedValue(new TypeError('Failed to fetch'))
    renderPage()

    expect(await screen.findByTestId('offline-strip')).toHaveTextContent(/Ești offline, vezi varianta din .*20\d\d/)
    expect(screen.getByText('Aria pătratului')).toBeInTheDocument()
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
    for (const note of screen.getAllByRole('textbox')) expect(note).toBeDisabled()
    expect(screen.queryByTestId('formula-drill-link')).not.toBeInTheDocument()
  })

  it('removes a formula and loads the sheet again', async () => {
    api.getFormulaSheet.mockResolvedValueOnce(sheet()).mockResolvedValue(sheet({ entries: [] }))
    api.removeFormula.mockResolvedValue(undefined)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Scoate din fișă: Aria pătratului' }))

    expect(api.removeFormula).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/Fișa e goală/)).toBeInTheDocument()
  })

  it('a saved note is still there when the student comes back to the sheet', async () => {
    api.getFormulaSheet.mockResolvedValue(sheet()) // the server's answer from before the note
    api.saveFormulaNote.mockResolvedValue(undefined)
    const { client, unmount } = renderWithQuery(<MemoryRouter><FormulaSheetPage /></MemoryRouter>)
    await userEvent.type(await screen.findByLabelText('Nota la Aria pătratului'), 'la arii')
    await userEvent.tab()
    await waitFor(() => expect(api.saveFormulaNote).toHaveBeenCalledWith(1, 'la arii'))
    unmount()

    renderWithQuery(<MemoryRouter><FormulaSheetPage /></MemoryRouter>, { client })
    expect(await screen.findByLabelText('Nota la Aria pătratului')).toHaveValue('la arii')
  })

  it('shows the error when the sheet does not load', async () => {
    api.getFormulaSheet.mockRejectedValue(new ApiError(500, 'Fișa nu s-a încărcat.'))
    renderPage()
    expect(await screen.findByTestId('error-state')).toHaveTextContent('Fișa nu s-a încărcat.')
  })
})
