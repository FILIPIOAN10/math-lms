import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GradebookExportDialog } from '@/components/GradebookExportDialog'
import { ApiError } from '@/lib/api'

const download = vi.hoisted(() => ({ saveBlob: vi.fn() }))
vi.mock('@/lib/download', async (original) => ({ ...(await original<typeof import('@/lib/download')>()), ...download }))

beforeEach(() => download.saveBlob.mockReset())

describe('GradebookExportDialog', () => {
  it('in December offers the first semester as Excel and downloads it named after the class', async () => {
    const file = new Blob(['x'])
    const request = vi.fn().mockResolvedValue(file)
    const onClose = vi.fn()
    render(<GradebookExportDialog open onClose={onClose} classId={8} className="Clasa a 8-a"
      today={new Date(2026, 11, 3)} downloadClassGrades={request} />)

    expect(screen.getByRole('radio', { name: /Semestrul I \(/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Excel/ })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))

    expect(request).toHaveBeenCalledWith(8, 'xlsx', { from: '2026-09-01', to: '2027-01-31' })
    await waitFor(() => expect(download.saveBlob).toHaveBeenCalledWith(file, 'note-Clasa a 8-a-sem1-2026.xlsx'))
    expect(onClose).toHaveBeenCalled()
  })

  it('a custom range as PDF; an end before the start cannot be sent', async () => {
    const request = vi.fn().mockResolvedValue(new Blob(['x']))
    render(<GradebookExportDialog open onClose={vi.fn()} classId={8} className="8A"
      today={new Date(2027, 2, 1)} downloadClassGrades={request} />)

    expect(screen.getByRole('radio', { name: /Semestrul II/ })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Alte zile' }))
    await userEvent.click(screen.getByRole('radio', { name: /PDF/ }))
    await userEvent.type(screen.getByLabelText('De la'), '2026-11-01')
    await userEvent.type(screen.getByLabelText('Până la'), '2026-10-01')
    expect(screen.getByText('Ziua de sfârșit e înaintea celei de început.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Descarcă' })).toBeDisabled()

    await userEvent.clear(screen.getByLabelText('Până la'))
    await userEvent.type(screen.getByLabelText('Până la'), '2026-11-30')
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))
    expect(request).toHaveBeenCalledWith(8, 'pdf', { from: '2026-11-01', to: '2026-11-30' })
  })

  it('a class of a past year starts with everything, and offers the semesters of that year', async () => {
    const request = vi.fn().mockResolvedValue(new Blob(['x']))
    render(<GradebookExportDialog open onClose={vi.fn()} classId={8} className="8A (2025–2026)" initialPeriod="all"
      today={new Date(2026, 5, 20)} downloadClassGrades={request} />)

    expect(screen.getByRole('radio', { name: 'Toate notele' })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))
    expect(request).toHaveBeenLastCalledWith(8, 'xlsx', {})
    await userEvent.click(screen.getByRole('radio', { name: /Semestrul I \(/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))
    expect(request).toHaveBeenLastCalledWith(8, 'xlsx', { from: '2025-09-01', to: '2026-01-31' })
  })

  it('says why when the file cannot be made', async () => {
    const request = vi.fn().mockRejectedValue(new ApiError(500, 'Serverul nu răspunde.'))
    render(<GradebookExportDialog open onClose={vi.fn()} classId={8} className="8A" downloadClassGrades={request} />)
    await userEvent.click(screen.getByRole('button', { name: 'Descarcă' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Serverul nu răspunde.')
    expect(download.saveBlob).not.toHaveBeenCalled()
  })
})
