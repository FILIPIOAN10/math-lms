import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Feedback } from '@/lib/api'
import { AdminFeedbackPage } from '@/pages/AdminFeedbackPage'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ listFeedback: vi.fn(), markFeedback: vi.fn(), replyToFeedback: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const feedback = (over: Partial<Feedback> = {}): Feedback => ({
  id: 5, createdAt: '2026-12-30T10:00:00Z', author: 'Ana Pop', role: 'STUDENT', page: '/quizzes',
  message: 'Nu merge poza.', userAgent: 'Firefox', status: 'NEW', reply: null, repliedAt: null, ...over,
})
const renderPage = () => renderWithQuery(<MemoryRouter><AdminFeedbackPage /></MemoryRouter>)

describe('AdminFeedbackPage', () => {
  beforeEach(() => {
    api.listFeedback.mockReset().mockResolvedValue([feedback()])
    api.markFeedback.mockReset().mockResolvedValue(feedback({ status: 'RESOLVED' }))
  })

  it('shows the unsolved messages first: the words, who wrote them and on which page', async () => {
    renderPage()
    const row = await screen.findByTestId('feedback-row')
    expect(row).toHaveTextContent('Nu merge poza.')
    expect(row).toHaveTextContent('Ana Pop · Elev')
    expect(row).toHaveTextContent('pagina /quizzes')
    expect(api.listFeedback).toHaveBeenCalledWith('NEW')
  })

  it('„Rezolvat” ticks one off, and the list is read again', async () => {
    renderPage()
    await screen.findByTestId('feedback-row')
    api.listFeedback.mockResolvedValue([])
    await userEvent.click(screen.getByRole('button', { name: 'Rezolvat' }))

    expect(api.markFeedback).toHaveBeenCalledWith(5, 'RESOLVED')
    expect(await screen.findByText('Niciun mesaj nerezolvat')).toBeInTheDocument()
  })

  it('a solved one can be opened again', async () => {
    api.listFeedback.mockResolvedValue([feedback({ status: 'RESOLVED', author: null })])
    renderPage()
    await userEvent.selectOptions(await screen.findByLabelText('Arată mesajele'), 'Toate')
    expect(api.listFeedback).toHaveBeenLastCalledWith(undefined)
    expect(await screen.findByTestId('feedback-row')).toHaveTextContent('cont șters')
    await userEvent.click(screen.getByRole('button', { name: 'Redeschide' }))
    expect(api.markFeedback).toHaveBeenCalledWith(5, 'NEW')
  })

  it('answers the author, who is told; the words stay when the sending fails', async () => {
    api.replyToFeedback.mockReset().mockRejectedValueOnce(new Error('Nu a mers.')).mockResolvedValue(feedback())
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Răspunde' }))
    expect(screen.getByRole('button', { name: 'Trimite răspunsul' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Răspunsul tău'), ' Am reparat. ')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite răspunsul' }))
    expect(await screen.findByText('Nu a mers.')).toBeInTheDocument()
    expect(screen.getByLabelText('Răspunsul tău')).toHaveValue(' Am reparat. ')

    api.listFeedback.mockResolvedValue([feedback({ status: 'RESOLVED', reply: 'Am reparat.', repliedAt: '2026-12-31T10:00:00Z' })])
    await userEvent.click(screen.getByRole('button', { name: 'Trimite răspunsul' }))
    expect(api.replyToFeedback).toHaveBeenLastCalledWith(5, 'Am reparat.')
    expect(await screen.findByTestId('feedback-reply')).toHaveTextContent('Am reparat.')
    expect(screen.getByRole('button', { name: 'Schimbă răspunsul' })).toBeInTheDocument()
  })

  it('nobody to answer once the account is gone', async () => {
    api.listFeedback.mockResolvedValue([feedback({ author: null })])
    renderPage()
    await screen.findByTestId('feedback-row')
    expect(screen.queryByRole('button', { name: 'Răspunde' })).toBeNull()
  })

  it('says when the tick did not reach the server', async () => {
    api.markFeedback.mockRejectedValue(new Error('Nu a mers.'))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Rezolvat' }))
    expect(await screen.findByText('Nu a mers.')).toBeInTheDocument()
    expect(screen.getByTestId('feedback-row')).toBeInTheDocument()
  })
})
