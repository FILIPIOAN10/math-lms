import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { ApiError, REFUSED_EVENT, type User } from '@/lib/api'
import { lastUser, rememberUser } from '@/lib/offlineStore'

const api = vi.hoisted(() => ({ getCurrentUser: vi.fn(), logout: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const student: User = { email: 'ana@x.ro', fullName: 'Ana', role: 'STUDENT', status: 'ACTIVE' }

function Who() {
  const { user, loading } = useAuth()
  if (loading) return <p>se verifică</p>
  return <p>{user ? `conectat: ${user.fullName}` : 'neconectat'}</p>
}

function renderApp() {
  return render(
    <AuthProvider>
      <Who />
    </AuthProvider>,
  )
}

describe('AuthProvider', () => {
  beforeEach(() => {
    api.getCurrentUser.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows the app with the signed-in user', async () => {
    api.getCurrentUser.mockResolvedValue(student)
    renderApp()
    expect(await screen.findByText('conectat: Ana')).toBeInTheDocument()
  })

  it('treats a 401 as signed out', async () => {
    api.getCurrentUser.mockRejectedValue(new ApiError(401, ''))
    renderApp()
    expect(await screen.findByText('neconectat')).toBeInTheDocument()
    expect(screen.queryByTestId('server-unreachable')).not.toBeInTheDocument()
  })

  it('treats another refusal as signed out, so nobody is locked behind the connection screen', async () => {
    api.getCurrentUser.mockRejectedValue(new ApiError(403, ''))
    renderApp()
    expect(await screen.findByText('neconectat')).toBeInTheDocument()
  })

  it.each([
    ['no network', new TypeError('Failed to fetch')],
    ['a bad gateway', new ApiError(502, '')],
    ['a server error', new ApiError(500, '')],
    ['too many requests', new ApiError(429, '')],
  ])('shows the connection screen, not the signed-out app, on %s', async (_, failure) => {
    api.getCurrentUser.mockRejectedValue(failure)
    renderApp()

    expect(await screen.findByTestId('server-unreachable')).toHaveTextContent('Nu ne putem conecta la server')
    expect(screen.queryByText('neconectat')).not.toBeInTheDocument()
  })

  it('carries on where the student was once "Reîncearcă" gets through', async () => {
    api.getCurrentUser.mockRejectedValueOnce(new ApiError(502, '')).mockResolvedValue(student)
    renderApp()

    await userEvent.click(await screen.findByRole('button', { name: 'Reîncearcă' }))

    expect(await screen.findByText('conectat: Ana')).toBeInTheDocument()
    expect(screen.queryByTestId('server-unreachable')).not.toBeInTheDocument()
  })

  it('tries again by itself every few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.getCurrentUser.mockRejectedValue(new TypeError('Failed to fetch'))
    renderApp()
    await screen.findByTestId('server-unreachable')

    api.getCurrentUser.mockResolvedValue(student)
    await act(() => vi.advanceTimersByTimeAsync(5000))

    await waitFor(() => expect(screen.getByText('conectat: Ana')).toBeInTheDocument())
  })

  it('tries again as soon as the device is back online', async () => {
    const listening = vi.spyOn(window, 'addEventListener')
    api.getCurrentUser.mockRejectedValue(new TypeError('Failed to fetch'))
    renderApp()
    await screen.findByTestId('server-unreachable')
    // The screen paints before the effect that listens for "online" runs: on a slow CI runner an event sent in
    // between was lost and the test failed now and then. Send it only once someone is listening.
    await waitFor(() => expect(listening).toHaveBeenCalledWith('online', expect.any(Function)))

    api.getCurrentUser.mockResolvedValue(student)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(await screen.findByText('conectat: Ana')).toBeInTheDocument()
  })

  it('says a retry that fails again, without leaving the screen', async () => {
    api.getCurrentUser.mockRejectedValue(new ApiError(503, ''))
    renderApp()

    await userEvent.click(await screen.findByRole('button', { name: 'Reîncearcă' }))

    expect(await screen.findByRole('button', { name: 'Reîncearcă' })).toBeEnabled()
    expect(screen.getByTestId('server-unreachable')).toBeInTheDocument()
  })

  describe('without internet, on a device that knows who was signed in', () => {
    const noInternet = new TypeError('Failed to fetch')
    beforeEach(() => {
      rememberUser(student)
      api.getCurrentUser.mockRejectedValue(noInternet)
    })
    afterEach(() => window.history.replaceState(null, '', '/'))

    it.each(['/fisa-formule', '/capitole', '/capitole/12'])('opens %s for the last known user', async (path) => {
      window.history.replaceState(null, '', path)
      renderApp()
      expect(await screen.findByText('conectat: Ana')).toBeInTheDocument()
      expect(screen.queryByTestId('server-unreachable')).not.toBeInTheDocument()
    })

    it('keeps the connection screen on any other page, with the way to what can be read', async () => {
      window.history.replaceState(null, '', '/capitole/12/exersare')
      renderApp()
      await screen.findByTestId('server-unreachable')
      expect(screen.getByRole('link', { name: 'Fișa mea de formule' })).toHaveAttribute('href', '/fisa-formule')
      expect(screen.getByRole('link', { name: 'Capitole EN' })).toHaveAttribute('href', '/capitole')
    })

    it.each([new ApiError(502, ''), new ApiError(500, '')])('shows the connection screen when the server is down, not the internet', async (down) => {
      window.history.replaceState(null, '', '/fisa-formule')
      api.getCurrentUser.mockRejectedValue(down)
      renderApp()
      await screen.findByTestId('server-unreachable')
      expect(screen.queryByRole('link', { name: 'Fișa mea de formule' })).not.toBeInTheDocument()
    })

    it('signs out, and keeps nothing, when the server says the session is over', async () => {
      window.history.replaceState(null, '', '/fisa-formule')
      renderApp()
      await screen.findByText('conectat: Ana')

      api.getCurrentUser.mockRejectedValue(new ApiError(401, ''))
      act(() => { window.dispatchEvent(new Event('online')) })

      expect(await screen.findByText('neconectat')).toBeInTheDocument()
      expect(lastUser()).toBeNull()
    })

    it('does not know a person who signed out', async () => {
      window.history.replaceState(null, '', '/fisa-formule')
      api.logout.mockResolvedValue(undefined)
      api.getCurrentUser.mockResolvedValue(student)
      const { unmount } = render(<AuthProvider><Expire /></AuthProvider>)
      await screen.findByText('conectat: Ana')
      await userEvent.click(screen.getByRole('button', { name: 'ieși' }))
      await screen.findByText('neconectat')
      unmount()

      api.getCurrentUser.mockRejectedValue(noInternet)
      renderApp()
      await screen.findByTestId('server-unreachable')
      expect(screen.queryByRole('link', { name: 'Fișa mea de formule' })).not.toBeInTheDocument()
    })
  })

  it('a refused call asks whether the student’s account still opens, once a minute at most', async () => {
    api.getCurrentUser.mockResolvedValue(student)
    const refuse = () => act(async () => { window.dispatchEvent(new Event(REFUSED_EVENT)) })
    render(<AuthProvider><Who /><Stopped /></AuthProvider>)
    await screen.findByText('conectat: Ana')
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1)

    // a parent took the agreement back while the student was working
    api.getCurrentUser.mockResolvedValue({ ...student, consentNeeded: true })
    await refuse()
    expect(await screen.findByText('cont oprit')).toBeInTheDocument()

    await refuse()
    expect(api.getCurrentUser).toHaveBeenCalledTimes(2)
  })

  it('a refused call of a teacher asks nothing: their account needs no agreement', async () => {
    api.getCurrentUser.mockResolvedValue({ ...student, role: 'TEACHER' })
    renderApp()
    await screen.findByText('conectat: Ana')
    await act(async () => { window.dispatchEvent(new Event(REFUSED_EVENT)) })
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1)
  })

  it('ends a session that expired by itself even when the server cannot be told', async () => {
    api.getCurrentUser.mockResolvedValue(student)
    api.logout.mockRejectedValue(new TypeError('Failed to fetch'))
    localStorage.setItem('mathlms-last-activity', String(Date.now()))
    render(
      <AuthProvider>
        <Expire />
      </AuthProvider>,
    )
    await screen.findByText('conectat: Ana')

    await userEvent.click(screen.getByRole('button', { name: 'expiră' }))

    expect(await screen.findByText('neconectat')).toBeInTheDocument()
    expect(api.logout).toHaveBeenCalled()
    expect(localStorage.getItem('mathlms-last-activity')).toBeNull()
  })

  it('forgets the activity of the person who signs out', async () => {
    api.getCurrentUser.mockResolvedValue(student)
    api.logout.mockResolvedValue(undefined)
    localStorage.setItem('mathlms-last-activity', String(Date.now()))
    render(
      <AuthProvider>
        <Expire />
      </AuthProvider>,
    )
    await screen.findByText('conectat: Ana')

    await userEvent.click(screen.getByRole('button', { name: 'ieși' }))

    expect(await screen.findByText('neconectat')).toBeInTheDocument()
    expect(localStorage.getItem('mathlms-last-activity')).toBeNull()
  })
})

function Stopped() {
  return useAuth().user?.consentNeeded ? <p>cont oprit</p> : null
}

function Expire() {
  const { user, logout, expireSession } = useAuth()
  return (
    <>
      <p>{user ? `conectat: ${user.fullName}` : 'neconectat'}</p>
      <button onClick={() => void expireSession()}>expiră</button>
      <button onClick={() => void logout()}>ieși</button>
    </>
  )
}
