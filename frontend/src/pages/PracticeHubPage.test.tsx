import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PracticeHubPage } from '@/pages/PracticeHubPage'
import { renderWithQuery } from '@/test/query'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getReviewToday: vi.fn(), getMistakeNotebook: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const show = () => renderWithQuery(<MemoryRouter><PracticeHubPage /></MemoryRouter>)

beforeEach(() => {
  api.getReviewToday.mockReset().mockResolvedValue({ remainingToday: 9 })
  api.getMistakeNotebook.mockReset().mockResolvedValue({ open: 4, learned: 0, chapters: [] })
})

describe('PracticeHubPage', () => {
  it('lists every way to practise, the daily one first', () => {
    show()
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/review', '/caiet-greseli', '/capitole', '/fisa-formule', '/dictionar', '/calcul-rapid', '/content'])
  })

  it('says how much waits in the review and in the mistake notebook', async () => {
    show()
    expect(await screen.findByText('9 întrebări azi')).toBeInTheDocument()
    expect(await screen.findByText('4 de lucrat')).toBeInTheDocument()
  })

  it('shows no number when nothing waits, and still lists the pages when the counts fail', async () => {
    api.getReviewToday.mockResolvedValue({ remainingToday: 0 })
    api.getMistakeNotebook.mockRejectedValue(new Error('offline'))
    show()
    await vi.waitFor(() => expect(api.getMistakeNotebook).toHaveBeenCalled())
    expect(screen.queryByText(/azi$/)).not.toBeInTheDocument()
    expect(screen.queryByText(/de lucrat/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(7)
  })
})
