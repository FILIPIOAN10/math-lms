import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { GlossaryPage } from '@/pages/GlossaryPage'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const auth = vi.hoisted(() => ({ value: { user: { role: 'STUDENT' } } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))
const api = vi.hoisted(() => ({
  getGlossary: vi.fn(), addGlossaryTerm: vi.fn(), updateGlossaryTerm: vi.fn(), deleteGlossaryTerm: vi.fn(), listEnChapters: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const terms = [
  { id: 1, term: 'Unghi drept', definition: 'Are 90 de grade.', chapterId: null, chapterCode: null },
  { id: 2, term: 'Ipotenuză', definition: 'Latura opusă unghiului drept.', chapterId: 6, chapterCode: 'G6' },
  { id: 3, term: 'Șir', definition: 'Numere în ordine.', chapterId: null, chapterCode: null },
]
const names = () => screen.getAllByTestId('glossary-row').map((row) => within(row).getByRole('heading').textContent)

function show(role: string, url = '/dictionar') {
  auth.value = { user: { role } }
  renderWithQuery(<MemoryRouter initialEntries={[url]}><GlossaryPage /></MemoryRouter>)
  return screen.findAllByTestId('glossary-row')
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset().mockResolvedValue(undefined))
  api.getGlossary.mockResolvedValue(terms)
  api.listEnChapters.mockResolvedValue([])
})

describe('GlossaryPage', () => {
  it('lists the terms in alphabetical order and finds one without diacritics', async () => {
    await show('STUDENT')
    expect(names()).toEqual(['Ipotenuză', 'Șir', 'Unghi drept'])
    expect(screen.getByRole('link', { name: 'Vezi capitolul G6' })).toHaveAttribute('href', '/capitole/6')
    expect(screen.queryByRole('button', { name: /Mai multe/ })).not.toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox'), 'sir')
    expect(names()).toEqual(['Șir'])
    await userEvent.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByRole('status')).toHaveTextContent('Niciun termen găsit.')
  })

  it('opens at the term a link names, until something else is typed', async () => {
    await show('PARENT', '/dictionar?termen=2')
    expect(names()).toEqual(['Ipotenuză'])
    await userEvent.clear(screen.getByRole('searchbox'))
    expect(names()).toHaveLength(3)
  })

  it('lets the admin add, correct and delete a term, and says when it is already there', async () => {
    await show('ADMIN')
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă termen' }))
    await userEvent.type(screen.getByLabelText('Termen'), 'șir')
    await userEvent.type(screen.getByLabelText('Ce înseamnă'), 'Numere.')
    api.addGlossaryTerm.mockRejectedValueOnce(new ApiError(409, '„șir” e deja în dicționar.'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('„șir” e deja în dicționar.')
    await userEvent.type(screen.getByLabelText('Termen'), ' de numere')
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))
    expect(api.addGlossaryTerm).toHaveBeenLastCalledWith({ term: 'șir de numere', definition: 'Numere.', chapterId: null })
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: 'Mai multe acțiuni pentru „Ipotenuză”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Șterge' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Șterge termenul' }))
    expect(api.deleteGlossaryTerm).toHaveBeenCalledWith(2)
  })

  it('says when there is none yet', async () => {
    api.getGlossary.mockResolvedValue([])
    auth.value = { user: { role: 'STUDENT' } }
    renderWithQuery(<MemoryRouter><GlossaryPage /></MemoryRouter>)
    expect(await screen.findByText('Dicționarul e gol')).toBeInTheDocument()
  })
})
