import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type MyConsent, type User } from '@/lib/api'
import { renderWithQuery } from '@/test/query'
import { ConsentPage } from '@/pages/ConsentPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({
  value: { user: null as User | null, loading: false, logout: vi.fn(), refreshUser: vi.fn() },
}))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const api = vi.hoisted(() => ({ getMyConsent: vi.fn(), getPrivacyInfo: vi.fn(), agreeForMyself: vi.fn(), askMyParent: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const stopped: User = { email: 'ana@x.ro', fullName: 'Ana Pop', role: 'STUDENT', status: 'ACTIVE', consentNeeded: true }
const consent = (over: Partial<MyConsent> = {}): MyConsent => ({
  state: 'NOT_ASKED', linkedParent: null, parentEmail: null, sentAt: null, answeredBy: null, answeredAt: null, ai: false, ...over,
})
const waiting = consent({ state: 'WAITING', parentEmail: 'mama@x.ro', sentAt: '2026-12-22T10:00:00Z' })
const PRIVACY = { operator: 'Școala 1', contact: 'date@scoala.ro', version: '2026-12-23', aiQuestions: false, aiPhotos: false }

function renderPage() {
  return renderWithQuery(
    <MemoryRouter initialEntries={['/acord']}>
      <Routes>
        <Route path="/acord" element={<ConsentPage />} />
        <Route path="/login" element={<p>pagina de conectare</p>} />
        <Route path="/" element={<p>acasă</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ConsentPage', () => {
  beforeEach(() => {
    auth.value = { user: stopped, loading: false, logout: vi.fn(), refreshUser: vi.fn().mockResolvedValue(undefined) }
    api.getPrivacyInfo.mockResolvedValue(PRIVACY)
    api.getMyConsent.mockResolvedValue(consent())
    api.agreeForMyself.mockResolvedValue(undefined)
    api.askMyParent.mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })

  it('is only for a student whose account waits: a visitor signs in, anyone else goes home', () => {
    auth.value.user = null
    const { unmount } = renderPage()
    expect(screen.getByText('pagina de conectare')).toBeInTheDocument()
    unmount()

    auth.value.user = { ...stopped, consentNeeded: false }
    renderPage()
    expect(screen.getByText('acasă')).toBeInTheDocument()
    expect(api.getMyConsent).not.toHaveBeenCalled()
  })

  it('asks the age without choosing an answer in advance, and offers nothing else until then', async () => {
    renderPage()
    expect(await screen.findByRole('group', { name: 'Ai împlinit 16 ani?' })).toBeInTheDocument()
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Sunt de acord' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Trimite cererea' })).toBeNull()
  })

  it('from 16 the student agrees for themselves, and then waits for the teacher', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Da, am 16 ani/ }))
    expect(screen.getByTestId('consent-points')).toHaveTextContent('Cine răspunde de date: Școala 1')
    expect(screen.getByTestId('consent-points')).toHaveTextContent('Ce păstrăm')
    expect(screen.queryByRole('checkbox')).toBeNull() // no AI function is on here: nothing to ask

    expect(screen.getByText(/profesorul tău confirmă, apoi se deschide contul/)).toBeInTheDocument()

    api.getMyConsent.mockResolvedValue(consent({ state: 'TO_CONFIRM', answeredBy: 'STUDENT' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))

    expect(api.agreeForMyself).toHaveBeenCalledWith(false)
    expect(await screen.findByRole('heading', { name: 'Așteptăm confirmarea profesorului' })).toBeInTheDocument()
    expect(screen.getByText(/Ai spus că ai 16 ani împliniți/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(auth.value.refreshUser).not.toHaveBeenCalled()
  })

  it('finds out by itself that the teacher confirmed the parent’s answer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.getMyConsent.mockResolvedValue({ ...waiting, state: 'TO_CONFIRM', answeredBy: 'PARENT_EMAIL' })
    renderPage()
    expect(await screen.findByText(/Un părinte a fost de acord, din email/)).toBeInTheDocument()

    api.getMyConsent.mockResolvedValue({ ...waiting, state: 'GIVEN', answeredBy: 'PARENT_EMAIL' })
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    await waitFor(() => expect(auth.value.refreshUser).toHaveBeenCalled())
  })

  it('the AI agreement is separate, optional and never ticked in advance', async () => {
    api.getPrivacyInfo.mockResolvedValue({ ...PRIVACY, aiQuestions: true })
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Da, am 16 ani/ }))
    const tick = await screen.findByRole('checkbox', { name: /funcțiile AI/ })
    expect(tick).not.toBeChecked()
    await userEvent.click(tick)
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(api.agreeForMyself).toHaveBeenCalledWith(true)
  })

  it('under 16 a parent is asked by email, and the page then waits', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Nu, am mai puțin de 16 ani/ }))
    expect(screen.queryByRole('button', { name: 'Sunt de acord' })).toBeNull()

    await userEvent.type(screen.getByLabelText('Emailul părintelui'), 'mama')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Adresa de email nu e corectă')
    expect(api.askMyParent).not.toHaveBeenCalled()

    api.getMyConsent.mockResolvedValue(waiting)
    await userEvent.type(screen.getByLabelText('Emailul părintelui'), '@x.ro')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }))
    expect(api.askMyParent).toHaveBeenCalledWith('mama@x.ro')
    expect(await screen.findByRole('heading', { name: 'Așteptăm acordul părintelui' })).toBeInTheDocument()
    expect(screen.getByText('mama@x.ro')).toBeInTheDocument()
  })

  it('a linked parent is asked without writing any address', async () => {
    api.getMyConsent.mockResolvedValue(consent({ linkedParent: 'Maria Pop' }))
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Nu, am mai puțin/ }))
    expect(screen.getByText('Maria Pop')).toBeInTheDocument()
    expect(screen.queryByLabelText('Emailul părintelui')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }))
    expect(api.askMyParent).toHaveBeenCalledWith(null)
  })

  it('while waiting, the email goes out again or to another address', async () => {
    api.getMyConsent.mockResolvedValue(waiting)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Trimite din nou' }))
    expect(api.askMyParent).toHaveBeenCalledWith(null)
    expect(await screen.findByRole('status')).toHaveTextContent('Am trimis emailul încă o dată')

    await userEvent.click(screen.getByRole('button', { name: 'Schimbă adresa' }))
    await userEvent.type(screen.getByLabelText('Emailul părintelui'), 'tata@x.ro')
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }))
    expect(api.askMyParent).toHaveBeenLastCalledWith('tata@x.ro')
  })

  it('the address of a linked parent cannot be changed from here', async () => {
    api.getMyConsent.mockResolvedValue({ ...waiting, linkedParent: 'Maria Pop' })
    renderPage()
    expect(await screen.findByRole('button', { name: 'Trimite din nou' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schimbă adresa' })).toBeNull()
  })

  it('finds out by itself that the parent agreed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.getMyConsent.mockResolvedValue(waiting)
    renderPage()
    await screen.findByRole('heading', { name: 'Așteptăm acordul părintelui' })
    expect(auth.value.refreshUser).not.toHaveBeenCalled()

    api.getMyConsent.mockResolvedValue({ ...waiting, state: 'GIVEN', answeredBy: 'PARENT_EMAIL' })
    await act(() => vi.advanceTimersByTimeAsync(20_000))
    await waitFor(() => expect(auth.value.refreshUser).toHaveBeenCalled())
  })

  it('a parent who refused: the account stays closed and says whom to ask', async () => {
    api.getMyConsent.mockResolvedValue(consent({ state: 'REFUSED', answeredBy: 'PARENT_EMAIL' }))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Contul tău e oprit' })).toBeInTheDocument()
    expect(screen.getByText(/îi poate spune profesorului/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('a student who took a parent’s agreement back is not asked their age: the parent answers again', async () => {
    api.getMyConsent.mockResolvedValue(consent({ state: 'WITHDRAWN', parentEmail: 'mama@x.ro', answeredBy: 'PARENT_EMAIL' }))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Contul tău e oprit' })).toBeInTheDocument()
    expect(screen.getByText('Ai retras acordul pentru cont.')).toBeInTheDocument()
    expect(screen.getByText(/părintele tău poate răspunde din nou/)).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
    for (const name of ['Trimite cererea', 'Trimite din nou', 'Intră în aplicație']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('shows the server’s reason and where things stand now when an answer is not accepted', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('radio', { name: /Da, am 16 ani/ }))
    api.agreeForMyself.mockRejectedValue(new ApiError(409, 'Cererea a plecat deja la un părinte.'))
    api.getMyConsent.mockResolvedValue(waiting)
    await userEvent.click(screen.getByRole('button', { name: 'Sunt de acord' }))
    expect(await screen.findByText('Cererea a plecat deja la un părinte.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Așteptăm acordul părintelui' })).toBeInTheDocument()
  })

  it('always leaves two ways out: the privacy page and signing out', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: 'Confidențialitate' })).toHaveAttribute('href', '/confidentialitate')
    await userEvent.click(screen.getByRole('button', { name: 'Deconectează-te' }))
    expect(auth.value.logout).toHaveBeenCalled()
  })

  it('says it when the state cannot be loaded', async () => {
    api.getMyConsent.mockRejectedValue(new ApiError(500, ''))
    renderPage()
    expect(await screen.findByTestId('error-state')).toBeInTheDocument()
  })
})
