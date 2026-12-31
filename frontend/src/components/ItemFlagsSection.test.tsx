import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithQuery } from '@/test/query'
import { ItemFlagsSection } from './ItemFlagsSection'

const api = vi.hoisted(() => ({ listItemFlags: vi.fn(), dismissItemFlags: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const flagged = {
  itemId: 7, quizId: 4, quizTitle: 'Fracții', statement: 'Cât face 2+2?', type: 'SINGLE_CHOICE', students: 3,
  reasons: [{ reason: 'WRONG_KEY', students: 2 }, { reason: 'TYPO', students: 1 }], notes: ['E 4, nu 5.'],
  oldest: '2026-12-30T08:00:00Z',
}

const renderSection = () => renderWithQuery(<MemoryRouter><ItemFlagsSection /></MemoryRouter>)

describe('ItemFlagsSection', () => {
  beforeEach(() => {
    api.listItemFlags.mockReset()
    api.dismissItemFlags.mockReset().mockResolvedValue(undefined)
  })

  it('says how many students, why, in whose words, and leads to the question and to its answer key', async () => {
    api.listItemFlags.mockResolvedValue([flagged])
    renderSection()

    const row = await screen.findByTestId('flagged-item')
    expect(row).toHaveTextContent('3 elevi')
    expect(row).toHaveTextContent('Răspunsul marcat corect e greșit (2) · E o greșeală de scriere (1)')
    expect(row).toHaveTextContent('„E 4, nu 5.”')
    expect(screen.getByRole('link', { name: 'Deschide întrebarea' })).toHaveAttribute('href', '/admin/quizzes/4?intrebare=7')
    expect(screen.getByRole('link', { name: 'Schimbă răspunsul corect' }))
      .toHaveAttribute('href', '/admin/quizzes/4/stats?vezi=intrebari&intrebare=7')
  })

  it('has no answer key to change when nobody says it is wrong', async () => {
    api.listItemFlags.mockResolvedValue([{ ...flagged, reasons: [{ reason: 'FIGURE', students: 3 }] }])
    renderSection()

    expect(await screen.findByText('Figura lipsește sau e greșită (3)')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Schimbă răspunsul corect' })).not.toBeInTheDocument()
  })

  it('„Am verificat” closes the question', async () => {
    api.listItemFlags.mockResolvedValueOnce([flagged]).mockResolvedValue([])
    renderSection()

    await userEvent.click(await screen.findByRole('button', { name: 'Am verificat' }))

    expect(api.dismissItemFlags).toHaveBeenCalledWith(7)
    await vi.waitFor(() => expect(screen.queryByTestId('flagged-item')).not.toBeInTheDocument())
  })
})
