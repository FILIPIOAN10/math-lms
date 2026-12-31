import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UsageSummary } from '@/lib/api'
import { AdminUsagePage } from '@/pages/AdminUsagePage'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ getUsage: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const usage = (over: Partial<UsageSummary> = {}): UsageSummary => ({
  days: 30, pages: [{ page: '/capitole/:id', role: 'STUDENT', count: 41 }, { page: '/', role: 'NONE', count: 2 }],
  testsStarted: 12, testsSubmitted: 9, testsLeft: 3, photosRejected: 1, toursSkipped: 0, tutorOpened: 5, lessonChecks: 0, ...over,
})
const renderPage = () => renderWithQuery(<MemoryRouter><AdminUsagePage /></MemoryRouter>)

describe('AdminUsagePage', () => {
  beforeEach(() => { api.getUsage.mockReset().mockResolvedValue(usage()) })

  it('lists the pages by role, and the tests started and handed in', async () => {
    renderPage()
    const rows = within(await screen.findByRole('table', { name: 'Paginile cele mai deschise' })).getAllByRole('row')
    expect(rows.map((r) => r.textContent)).toEqual(['PaginaRolDeschideri', '/capitole/:idElev41', '/Cont neaprobat2'])
    expect(screen.getByText('Teste începute / predate').parentElement).toHaveTextContent('12 / 9')
    expect(api.getUsage).toHaveBeenCalledWith(30)
  })

  it('asks again for another period', async () => {
    renderPage()
    await userEvent.selectOptions(await screen.findByLabelText('Perioada'), 'Ultimele 7 zile')
    expect(api.getUsage).toHaveBeenLastCalledWith(7)
  })

  it('says when nothing was opened, and when the numbers did not load', async () => {
    api.getUsage.mockResolvedValue(usage({ pages: [] }))
    const { unmount } = renderPage()
    expect(await screen.findByText('Nicio pagină deschisă în perioada aleasă.')).toBeInTheDocument()
    unmount()

    api.getUsage.mockRejectedValue(new Error('down'))
    renderPage()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
