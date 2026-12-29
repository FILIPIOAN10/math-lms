import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminMisconceptionsPage } from '@/pages/AdminMisconceptionsPage'
import type { Misconception } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listMisconceptions: vi.fn(), listUntaggedExplanations: vi.fn(), listEnChapters: vi.fn(), createMisconception: vi.fn(),
  updateMisconception: vi.fn(), deleteMisconception: vi.fn(), tagExplanation: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const entry = (over: Partial<Misconception> = {}): Misconception => ({
  id: 4, name: 'Adună numitorii', explanation: 'Aduci la același numitor.', chapter: { id: 7, code: 'A3', title: 'Fracții' },
  options: 3, editable: true, ...over,
})

function renderPage() {
  return render(<MemoryRouter><AdminMisconceptionsPage /></MemoryRouter>)
}

describe('AdminMisconceptionsPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset())
    api.listMisconceptions.mockResolvedValue([entry(), entry({ id: 5, name: 'Confundă aria cu perimetrul', explanation: null,
      chapter: null, options: 0, editable: false })])
    api.listUntaggedExplanations.mockResolvedValue([{ text: 'A adunat numitorii.', options: 2, example: '1/2 + 1/3' }])
    api.listEnChapters.mockResolvedValue([
      { id: 7, code: 'A3', title: 'Fracții', area: 'ALGEBRA', position: 3, parentId: null },
      { id: 70, code: 'A3.1', title: 'Secțiune', area: 'ALGEBRA', position: 1, parentId: 7 },
    ])
  })

  it('lists the catalogue: the chapter, how many options, a menu only on what the teacher may change', async () => {
    renderPage()

    const list = await screen.findByTestId('misconceptions')
    expect(list).toHaveTextContent('A3 · Fracții · la 3 variante')
    expect(list).toHaveTextContent('nicio variantă etichetată')
    expect(within(list).getAllByRole('button', { name: /Acțiuni pentru/ })).toHaveLength(1)
  })

  it('groups an explanation already written into a catalogue mistake', async () => {
    api.tagExplanation.mockResolvedValue(2)
    renderPage()

    const rows = await screen.findByTestId('untagged-explanations')
    expect(rows).toHaveTextContent('2 variante · de exemplu la')
    await userEvent.selectOptions(within(rows).getByRole('combobox'), '4')
    await userEvent.click(within(rows).getByRole('button', { name: 'Etichetează' }))

    expect(api.tagExplanation).toHaveBeenCalledWith(4, 'A adunat numitorii.')
    expect(await screen.findByRole('status')).toHaveTextContent('Am etichetat 2 variante cu „Adună numitorii”.')
  })

  it('makes an explanation a new mistake, under a name the teacher can shorten', async () => {
    api.createMisconception.mockResolvedValue(entry({ id: 9, name: 'Adună numitorii' }))
    api.tagExplanation.mockResolvedValue(2)
    renderPage()

    const rows = await screen.findByTestId('untagged-explanations')
    await userEvent.selectOptions(within(rows).getByRole('combobox'), 'new')
    const name = within(rows).getByRole('textbox')
    expect(name).toHaveValue('A adunat numitorii.')
    await userEvent.clear(name)
    await userEvent.type(name, 'Adună numitorii')
    await userEvent.click(within(rows).getByRole('button', { name: 'Etichetează' }))

    expect(api.createMisconception).toHaveBeenCalledWith({ name: 'Adună numitorii' })
    expect(api.tagExplanation).toHaveBeenCalledWith(9, 'A adunat numitorii.')
  })

  it('adds a mistake with its chapter, offering chapters only (not their sections)', async () => {
    api.createMisconception.mockResolvedValue(entry({ id: 9, name: 'Uită semnul' }))
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Adaugă o greșeală' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Numele greșelii'), 'Uită semnul')
    expect(within(within(dialog).getByLabelText('Capitolul EN (opțional)')).getAllByRole('option')).toHaveLength(2)
    await userEvent.selectOptions(within(dialog).getByLabelText('Capitolul EN (opțional)'), '7')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvează' }))

    expect(api.createMisconception).toHaveBeenCalledWith({ name: 'Uită semnul', explanation: null, enChapterId: 7 })
    expect(await screen.findByRole('status')).toHaveTextContent('Am salvat „Uită semnul”.')
  })
})
