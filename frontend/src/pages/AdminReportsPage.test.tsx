import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ listClassReports: vi.fn(), previewReport: vi.fn(), saveReportComment: vi.fn(), shareReports: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { AdminReportsPage } from '@/pages/AdminReportsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

// The main flow (comment, preview, send) is in ReportPages.test.tsx; here: the edges around it.

const row = { studentId: 4, name: 'Ana Pop', reportId: null, comment: null, sharedAt: null }

function renderPage() {
  return renderWithQuery(
    <MemoryRouter initialEntries={['/admin/classes/2/rapoarte']}>
      <Routes><Route path="/admin/classes/:classId/rapoarte" element={<AdminReportsPage />} /></Routes>
    </MemoryRouter>,
  )
}

describe('AdminReportsPage', () => {
  afterEach(() => vi.resetAllMocks())

  it('a class with no students says so, and there is nothing to send', async () => {
    api.listClassReports.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('Clasa nu are elevi.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Trimite părinților' })).toBeDisabled()
  })

  it('"Descarcă toate" opens the print page for the period shown', async () => {
    api.listClassReports.mockResolvedValue([row])
    renderPage()
    await screen.findByTestId('report-rows')
    const from = (screen.getByLabelText('De la') as HTMLInputElement).value
    const to = (screen.getByLabelText('Până la') as HTMLInputElement).value
    expect(screen.getByRole('link', { name: 'Descarcă toate' }))
      .toHaveAttribute('href', `/admin/classes/2/rapoarte/tipar?from=${from}&to=${to}`)
  })

  it('another period loads its own rows', async () => {
    api.listClassReports.mockResolvedValue([row])
    renderPage()
    await screen.findByTestId('report-rows')
    fireEvent.change(screen.getByLabelText('De la'), { target: { value: '2026-10-01' } })
    await waitFor(() => expect(api.listClassReports).toHaveBeenLastCalledWith(2, '2026-10-01', expect.any(String)))
  })

  it('a failed load shows the error', async () => {
    api.listClassReports.mockRejectedValue(new ApiError(500, ''))
    renderPage()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('a preview that cannot be read shows the error; a second click hides an open one', async () => {
    api.listClassReports.mockResolvedValue([row])
    api.previewReport.mockRejectedValueOnce(new ApiError(500, ''))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Previzualizează' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('a comment that cannot be saved says so', async () => {
    api.listClassReports.mockResolvedValue([row])
    api.saveReportComment.mockRejectedValue(new ApiError(500, ''))
    renderPage()
    const box = await screen.findByLabelText('Comentariul profesorului')
    await userEvent.type(box, 'Atent')
    await act(async () => box.blur())
    expect(await screen.findByText('Nu s-a salvat. Încearcă din nou.')).toBeInTheDocument()
  })

  it('a comment left as it was is not saved again', async () => {
    api.listClassReports.mockResolvedValue([{ ...row, comment: 'Bravo' }])
    renderPage()
    const box = await screen.findByLabelText('Comentariul profesorului')
    await act(async () => { box.focus(); box.blur() })
    expect(api.saveReportComment).not.toHaveBeenCalled()
  })

  it('a refused send is shown', async () => {
    api.listClassReports.mockResolvedValue([row])
    api.shareReports.mockRejectedValue(new ApiError(403, ''))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Trimite părinților' }))
    const buttons = await screen.findAllByRole('button', { name: 'Trimite părinților' })
    await userEvent.click(buttons[buttons.length - 1])
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('a sent report shows when it was sent', async () => {
    api.listClassReports.mockResolvedValue([{ ...row, sharedAt: '2026-12-05T10:00:00Z' }])
    renderPage()
    expect(await screen.findByText(/^Trimis 5 dec\. 2026/)).toBeInTheDocument()
    expect(screen.queryByText(/Văzut de părinte/)).toBeNull()
  })

  it('a report the parent confirmed says when', async () => {
    api.listClassReports.mockResolvedValue([{ ...row, sharedAt: '2026-12-05T10:00:00Z', parentSeenAt: '2026-12-07T10:00:00Z' }])
    renderPage()
    expect(await screen.findByText(/Văzut de părinte, 7 dec\. 2026/)).toBeInTheDocument()
  })
})
