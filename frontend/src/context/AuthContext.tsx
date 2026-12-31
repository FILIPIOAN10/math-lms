import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ServerUnreachable } from '@/components/ServerUnreachable'
import {
  ApiError,
  getCurrentUser,
  REFUSED_EVENT,
  login as apiLogin,
  logout as apiLogout,
  verifyTwoFactor as apiVerifyTwoFactor,
  type User,
} from '@/lib/api'
import { clearAllAnswerQueues } from '@/lib/answerQueue'
import { isNoAnswer } from '@/lib/errors'
import { clearOffline, lastUser, rememberUser } from '@/lib/offlineStore'
import { clearCached, queryClient } from '@/lib/queryClient'
import { forgetActivity } from '@/lib/idleSession'
import { forgetReturnOnSignOut } from '@/lib/returnTo'
import { unsubscribePush } from '@/lib/push'
import { flush as flushUsage } from '@/lib/usage'

interface AuthContextValue {
  user: User | null
  loading: boolean
  /** The user, or null when the authenticator code is still needed (then call `verifyTwoFactor`). */
  login: (email: string, password: string) => Promise<User | null>
  verifyTwoFactor: (code: string) => Promise<User>
  /** Re-reads the signed-in user (e.g. after turning two-step sign-in on). */
  refreshUser: () => Promise<void>
  logout: () => Promise<void>
  /**
   * A sign-out the person did not ask for (an idle hour, or the server already closed the session): signed out here
   * even when the server cannot be told, since it ends that session by itself anyway.
   */
  expireSession: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

/** How often the check runs again while the server does not answer. */
const RETRY_MS = 5000

/** After a refused call, how long until another one may ask again whether the account still opens. */
const RECHECK_MS = 60_000

/** No answer about the session at all (no network, a server error, rate limited), as opposed to "you are signed out". */
function isUnreachable(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 429
}

/** The pages that open without internet, from what this device kept (lib/offlineStore). */
const READABLE_OFFLINE = /^\/(fisa-formule|dictionar|capitole(\/\d+)?)\/?$/

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  /** `lost`: no answer, the connection screen shows. `reading`: no internet, but the page can be read from this device. */
  const [connection, setConnection] = useState<'ok' | 'lost' | 'reading'>('ok')
  // No internet, but this device knows who was signed in: the connection screen then names what can be read.
  const [offlineUser, setOfflineUser] = useState<User | null>(null)
  const readOffline = useRef(false)

  const checkSession = useCallback(async () => {
    try {
      const current = await getCurrentUser()
      rememberUser(current)
      setUser(current)
      setConnection('ok')
      if (readOffline.current) {
        readOffline.current = false
        void queryClient.invalidateQueries() // what the pages could not load, or showed from a copy
      }
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        console.error('Auth check failed', error)
      }
      if (isUnreachable(error)) {
        const known = isNoAnswer(error) ? lastUser() : null
        setOfflineUser(known)
        if (known && READABLE_OFFLINE.test(window.location.pathname)) {
          readOffline.current = true
          setUser((u) => u ?? known)
        }
        // Once reading, going on to another page keeps the app: that page says by itself what it could not load.
        setConnection(readOffline.current ? 'reading' : 'lost')
        return
      }
      setConnection('ok')
      if (readOffline.current) {
        readOffline.current = false
        clearCached()
        setUser(null)
      } else {
        // The server's word: nobody is signed in here, so nothing to read offline stays on the device.
        void clearOffline()
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkSession()
  }, [checkSession])

  useEffect(() => {
    if (connection === 'ok') return
    const retry = () => void checkSession()
    const timer = window.setInterval(retry, RETRY_MS)
    window.addEventListener('online', retry)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', retry)
    }
  }, [connection, checkSession])

  // A parent can take their agreement back while the student is here: every call is then refused, and the page to
  // show is /acord. Asked once a minute at most, since a page may be refused for other reasons too.
  const checkedAt = useRef(0)
  const openStudent = user?.role === 'STUDENT' && !user.consentNeeded
  useEffect(() => {
    if (!openStudent) return
    const refused = () => {
      if (Date.now() - checkedAt.current < RECHECK_MS) return
      checkedAt.current = Date.now()
      void checkSession()
    }
    window.addEventListener(REFUSED_EVENT, refused)
    return () => window.removeEventListener(REFUSED_EVENT, refused)
  }, [openStudent, checkSession])

  function enter(loggedIn: User) {
    rememberUser(loggedIn)
    setUser(loggedIn)
  }

  async function login(email: string, password: string) {
    clearCached() // a new sign-in may be someone else: nothing the last one loaded may show
    const loggedIn = await apiLogin(email, password)
    if (loggedIn) enter(loggedIn)
    return loggedIn
  }

  async function verifyTwoFactor(code: string) {
    const loggedIn = await apiVerifyTwoFactor(code)
    clearCached()
    enter(loggedIn)
    return loggedIn
  }

  async function refreshUser() {
    enter(await getCurrentUser())
  }

  function forgetThisPerson() {
    // Reading without internet ends here too: the check must not bring this person back.
    readOffline.current = false
    setConnection('ok')
    // Counted for this person's role, not for whoever signs in next.
    flushUsage()
    // Answers waiting for a connection belong to this person: the next one on this computer must not send them.
    clearAllAnswerQueues()
    // Nor any page they loaded (lib/queryClient).
    clearCached()
    // The page they leave is theirs: the next person signing in here must not be sent to it.
    forgetReturnOnSignOut()
    // Nor their idle hour: the next session's starts at its own sign-in.
    forgetActivity()
  }

  async function logout() {
    forgetThisPerson()
    await unsubscribePush().catch(() => undefined)
    await apiLogout()
    setUser(null)
  }

  async function expireSession() {
    forgetThisPerson()
    await unsubscribePush().catch(() => undefined)
    try {
      await apiLogout()
    } catch {
      // Offline after a sleep, say: the server closes an idle session by itself.
    }
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, verifyTwoFactor, refreshUser, logout, expireSession }}>
      {connection === 'lost' ? <ServerUnreachable onRetry={checkSession} reader={offlineUser} /> : children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
