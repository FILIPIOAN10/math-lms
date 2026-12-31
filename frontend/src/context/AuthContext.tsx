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
import { clearCached } from '@/lib/queryClient'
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [unreachable, setUnreachable] = useState(false)

  const checkSession = useCallback(async () => {
    try {
      setUser(await getCurrentUser())
      setUnreachable(false)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        console.error('Auth check failed', error)
      }
      setUnreachable(isUnreachable(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkSession()
  }, [checkSession])

  useEffect(() => {
    if (!unreachable) return
    const retry = () => void checkSession()
    const timer = window.setInterval(retry, RETRY_MS)
    window.addEventListener('online', retry)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', retry)
    }
  }, [unreachable, checkSession])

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

  async function login(email: string, password: string) {
    clearCached() // a new sign-in may be someone else: nothing the last one loaded may show
    const loggedIn = await apiLogin(email, password)
    if (loggedIn) setUser(loggedIn)
    return loggedIn
  }

  async function verifyTwoFactor(code: string) {
    const loggedIn = await apiVerifyTwoFactor(code)
    clearCached()
    setUser(loggedIn)
    return loggedIn
  }

  async function refreshUser() {
    setUser(await getCurrentUser())
  }

  function forgetThisPerson() {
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
      {unreachable ? <ServerUnreachable onRetry={checkSession} /> : children}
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
