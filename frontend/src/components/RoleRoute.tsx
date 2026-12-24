import { type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { LoginRedirect } from '@/components/LoginRedirect'
import { useAuth } from '@/context/AuthContext'
import { type Role } from '@/lib/api'
import { LoadingPage } from '@/components/LoadingCards'

/**
 * Gate for screens meant for exactly one role (e.g. the student's quiz pages). Same checks as
 * {@link AdminRoute}: unauthenticated -> /login, non-active -> /pending, a student without the agreement -> /acord, wrong role -> home.
 * The backend enforces the same rule (@PreAuthorize); this only keeps people off pages that would
 * answer them with 403s.
 */
export function RoleRoute({ role, children }: { role: Role; children: ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <LoadingPage />
  }

  if (!user) {
    return <LoginRedirect />
  }

  if (user.status !== 'ACTIVE') {
    return <Navigate to="/pending" replace />
  }

  if (user.consentNeeded) {
    return <Navigate to="/acord" replace />
  }

  if (user.role !== role) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
