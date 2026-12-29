import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ChildConsent } from '@/lib/api'
import { renderWithQuery } from '@/test/query'
import { ChildConsentCards, ChildConsentsSection } from '@/components/consent/ChildConsents'

const api = vi.hoisted(() => ({ listChildConsents: vi.fn(), answerForChild: vi.fn(), getPrivacyInfo: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const child = (over: Partial<ChildConsent> = {}): ChildConsent => ({
  studentId: 4, studentName: 'Ana Pop', state: 'WAITING', answeredBy: null, answeredAt: null, ai: false, ...over,
})
const given = child({ state: 'GIVEN', answeredBy: 'PARENT_ACCOUNT', answeredAt: '2026-12-22T10:00:00Z' })

describe('a parent’s agreement from their own account', () => {
  beforeEach(() => {
    api.getPrivacyInfo.mockResolvedValue({ operator: 'Școala 1', contact: '', version: '2026-12-23', aiQuestions: false, aiPhotos: false })
    api.listChildConsents.mockResolvedValue([child(), child({ ...given, studentId: 5, studentName: 'Dan Pop' })])
    api.answerForChild.mockResolvedValue(undefined)
  })
  afterEach(() => vi.resetAllMocks())

  it('a child whose answer waits for the teacher: the linked parent may answer instead', async () => {
    api.listChildConsents.mockResolvedValue([child({ state: 'TO_CONFIRM', answeredBy: 'STUDENT', answeredAt: '2026-12-22T10:00:00Z' })])
    renderWithQuery(<MemoryRouter><ChildConsentCards /></MemoryRouter>)
    const card = await screen.findByTestId('child-consent')
    expect(card).toHaveTextContent('așteaptă confirmarea profesorului')
    expect(card).toHaveTextContent('A spus că are 16 ani împliniți.')
    await userEvent.click(within(card).getByRole('button', { name: 'Răspund eu' }))
    expect(await screen.findByRole('dialog', { name: 'Contul lui Ana Pop' })).toBeInTheDocument()
  })

  it('the home shows only the child who waits, and the card leaves once the parent agrees', async () => {
    renderWithQuery(<MemoryRouter><ChildConsentCards /></MemoryRouter>)
    const card = await screen.findByTestId('child-consent')
    expect(card).toHaveTextContent('Ana Pop are nevoie de acordul tău')

    await userEvent.click(within(card).getByRole('button', { name: 'Citește și răspunde' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByLabelText('Numele tău')).toBeNull() // the account already says who they are
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Sunt părintele/ }))
    api.listChildConsents.mockResolvedValue([given])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sunt de acord' }))

    expect(api.answerForChild).toHaveBeenCalledWith(4, { agree: true, guardian: true, ai: false, erase: false })
    await vi.waitFor(() => expect(screen.queryByTestId('child-consent')).toBeNull())
  })

  it('a child the parent stopped stays in sight, with the way back', async () => {
    api.listChildConsents.mockResolvedValue([child({ state: 'REFUSED', answeredBy: 'PARENT_ACCOUNT', answeredAt: '2026-12-22T10:00:00Z' })])
    renderWithQuery(<MemoryRouter><ChildConsentCards /></MemoryRouter>)
    expect(await screen.findByTestId('child-consent')).toHaveTextContent('Contul lui Ana Pop e oprit')
    expect(screen.getByRole('button', { name: 'M-am răzgândit' })).toBeInTheDocument()
  })

  it('a child who took the agreement back: both places say so, and the parent may give it again', async () => {
    api.listChildConsents.mockResolvedValue([child({ state: 'WITHDRAWN', answeredBy: 'PARENT_ACCOUNT', answeredAt: '2026-12-22T10:00:00Z' })])
    renderWithQuery(<MemoryRouter><ChildConsentCards /><ChildConsentsSection /></MemoryRouter>)
    const card = await screen.findByTestId('child-consent')
    expect(card).toHaveTextContent('Ana Pop a retras acordul pentru cont')
    expect(screen.getByTestId('child-consent-4')).toHaveTextContent('A retras acordul')
    await userEvent.click(within(card).getByRole('button', { name: 'Citește și răspunde' }))
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sunt de acord' })).toBeInTheDocument()
  })

  it('shows nothing when every child has the agreement, or the app does not ask for it', async () => {
    api.listChildConsents.mockResolvedValue([])
    const { container } = renderWithQuery(<MemoryRouter><ChildConsentCards /></MemoryRouter>)
    await vi.waitFor(() => expect(api.listChildConsents).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })

  it('„Contul meu” lists every child, and takes an agreement back in two presses', async () => {
    renderWithQuery(<MemoryRouter><ChildConsentsSection /></MemoryRouter>)
    const dan = await screen.findByTestId('child-consent-5')
    expect(dan).toHaveTextContent('Acordul e dat')
    await userEvent.click(within(dan).getByRole('button', { name: 'Retrag acordul' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Nu sunt de acord' }))
    expect(api.answerForChild).toHaveBeenCalledWith(5, { agree: false, guardian: false, ai: false, erase: false })
  })

  it('a child who said they are 16: the parent can answer instead', async () => {
    api.listChildConsents.mockResolvedValue([child({ state: 'GIVEN', answeredBy: 'STUDENT', answeredAt: '2026-12-22T10:00:00Z' })])
    renderWithQuery(<MemoryRouter><ChildConsentsSection /></MemoryRouter>)
    const ana = await screen.findByTestId('child-consent-4')
    expect(ana).toHaveTextContent('A spus că are 16 ani împliniți')
    await userEvent.click(within(ana).getByRole('button', { name: 'Răspund eu' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('care nu a împlinit 16 ani')
  })

  it('an answer that is not accepted stays in the dialog with the reason', async () => {
    api.answerForChild.mockRejectedValue(new ApiError(500, ''))
    renderWithQuery(<MemoryRouter><ChildConsentCards /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Citește și răspunde' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Sunt părintele/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sunt de acord' }))
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
  })
})
