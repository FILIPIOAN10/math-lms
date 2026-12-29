import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ParentRequest } from '@/lib/api'
import { renderWithQuery } from '@/test/query'
import { ParentConsentPage } from '@/pages/ParentConsentPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ viewParentRequest: vi.fn(), answerParentRequest: vi.fn(), getPrivacyInfo: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const request = (over: Partial<ParentRequest> = {}): ParentRequest => ({
  studentName: 'Ana Pop', classes: ['8A'], state: 'WAITING', answeredBy: null, answeredAt: null, ai: false, ...over,
})
const given = request({ state: 'GIVEN', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-22T10:00:00Z' })
const PRIVACY = { operator: 'Școala 1', contact: 'date@scoala.ro', version: '2026-12-23', aiQuestions: false, aiPhotos: false }

const renderPage = (address = '/acord-parinte#cod123') =>
  renderWithQuery(<MemoryRouter initialEntries={[address]}><ParentConsentPage /></MemoryRouter>)

const guardianTick = () => screen.getByRole('checkbox', { name: /Sunt părintele sau tutorele legal al lui Ana Pop/ })

describe('ParentConsentPage', () => {
  beforeEach(() => {
    api.getPrivacyInfo.mockResolvedValue(PRIVACY)
    api.viewParentRequest.mockResolvedValue(request())
    api.answerParentRequest.mockResolvedValue(given)
  })
  afterEach(() => vi.resetAllMocks())

  it('says whose account it is; opening the link answers nothing', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Contul lui Ana Pop' })).toBeInTheDocument()
    expect(screen.getByText(/din 8A/)).toBeInTheDocument()
    expect(api.viewParentRequest).toHaveBeenCalledWith('cod123')
    expect(api.answerParentRequest).not.toHaveBeenCalled()
  })

  it('agreeing needs the parent’s name and the tick that they are the parent', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Contul lui Ana Pop' })
    expect(guardianTick()).not.toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Scrie-ți numele')
    await userEvent.type(screen.getByLabelText('Numele tău'), 'Maria Pop')
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Bifează că ești părintele')
    expect(api.answerParentRequest).not.toHaveBeenCalled()

    await userEvent.click(guardianTick())
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', 'Maria Pop', { agree: true, guardian: true, ai: false, erase: false })
    expect(await screen.findByRole('status')).toHaveTextContent('Acordul e dat')
  })

  it('the AI functions are a separate, empty tick, shown only where one is on', async () => {
    api.getPrivacyInfo.mockResolvedValue({ ...PRIVACY, aiPhotos: true })
    renderPage()
    const ai = await screen.findByRole('checkbox', { name: /funcțiile AI/ })
    expect(ai).not.toBeChecked()
    await userEvent.type(screen.getByLabelText('Numele tău'), 'Maria Pop')
    await userEvent.click(guardianTick())
    await userEvent.click(ai)
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', 'Maria Pop', expect.objectContaining({ ai: true }))
  })

  it('refusing takes no name, says what happens and offers the deletion', async () => {
    api.answerParentRequest.mockResolvedValue(request({ state: 'REFUSED', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-22T10:00:00Z' }))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Nu sunt de acord' }))
    expect(screen.getByTestId('parent-refuses')).toHaveTextContent('Contul lui Ana Pop se oprește')
    expect(api.answerParentRequest).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('checkbox', { name: /ștergerea datelor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Nu sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', '', { agree: false, guardian: false, ai: false, erase: true })
    expect(await screen.findByRole('status')).toHaveTextContent('nu sunt de acord')
    expect(screen.getByRole('button', { name: 'M-am răzgândit' })).toBeInTheDocument()
  })

  it('an answer the teacher has yet to confirm says so, and can be taken back at once', async () => {
    api.answerParentRequest.mockResolvedValue({ ...given, state: 'TO_CONFIRM' })
    renderPage()
    await userEvent.type(await screen.findByLabelText('Numele tău'), 'Maria Pop')
    await userEvent.click(guardianTick())
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    const answered = await screen.findByTestId('parent-answered')
    expect(answered).toHaveTextContent('Acordul e dat')
    expect(answered).toHaveTextContent('se deschide după ce profesorul confirmă')
    expect(answered).not.toHaveTextContent('poate folosi aplicația')
    expect(screen.getByRole('button', { name: 'Retrag acordul' })).toBeInTheDocument()
  })

  it('the same link takes the agreement back later, as easily as it was given', async () => {
    api.viewParentRequest.mockResolvedValue(given)
    renderPage()
    expect(await screen.findByTestId('parent-answered')).toHaveTextContent('Ana Pop poate folosi aplicația')
    await userEvent.click(screen.getByRole('button', { name: 'Retrag acordul' }))
    await userEvent.click(screen.getByRole('button', { name: 'Nu sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', '', expect.objectContaining({ agree: false }))
  })

  it('after the child took the agreement back, the same link says so and takes a new answer', async () => {
    api.viewParentRequest.mockResolvedValue({ ...given, state: 'WITHDRAWN' })
    renderPage()
    expect(await screen.findByText(/Ana Pop a retras acordul/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Numele tău'), 'Maria Pop')
    await userEvent.click(guardianTick())
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', 'Maria Pop', expect.objectContaining({ agree: true }))
    expect(await screen.findByTestId('parent-answered')).toHaveTextContent('Acordul e dat')
  })

  it('"Înapoi" from taking it back changes nothing', async () => {
    api.viewParentRequest.mockResolvedValue(given)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Retrag acordul' }))
    await userEvent.click(screen.getByRole('button', { name: 'Înapoi' }))
    expect(screen.getByTestId('parent-answered')).toBeInTheDocument()
    expect(api.answerParentRequest).not.toHaveBeenCalled()
  })

  it('over a child who said they are 16, a refusal needs the tick too', async () => {
    api.viewParentRequest.mockResolvedValue(request({ state: 'GIVEN', answeredBy: 'STUDENT', answeredAt: '2026-12-22T10:00:00Z' }))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Retrag acordul' }))
    await userEvent.click(screen.getByRole('button', { name: 'Nu sunt de acord' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Bifează că ești părintele')
    await userEvent.click(guardianTick())
    await userEvent.click(screen.getByRole('button', { name: 'Nu sunt de acord' }))
    expect(api.answerParentRequest).toHaveBeenCalledWith('cod123', '', expect.objectContaining({ agree: false, guardian: true }))
  })

  it('a dead link says why, and offers nothing to press', async () => {
    api.viewParentRequest.mockRejectedValue(new ApiError(410, 'Linkul nu mai e bun: cererea a plecat la altă adresă.'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('cererea a plecat la altă adresă')
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull()
  })

  it('a link cut short never reaches the server', () => {
    renderPage('/acord-parinte')
    expect(screen.getByRole('alert')).toHaveTextContent('Linkul nu e întreg')
    expect(api.viewParentRequest).not.toHaveBeenCalled()
  })

  it('a server that does not answer can be asked again', async () => {
    api.viewParentRequest.mockRejectedValueOnce(new ApiError(503, ''))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Încearcă din nou' }))
    expect(await screen.findByRole('heading', { name: 'Contul lui Ana Pop' })).toBeInTheDocument()
  })

  it('keeps the form when the answer is not accepted', async () => {
    api.answerParentRequest.mockRejectedValue(new ApiError(429, ''))
    renderPage()
    await userEvent.type(await screen.findByLabelText('Numele tău'), 'Maria Pop')
    await userEvent.click(guardianTick())
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Numele tău')).toHaveValue('Maria Pop')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sunt de acord' })).toBeEnabled())
  })
})
