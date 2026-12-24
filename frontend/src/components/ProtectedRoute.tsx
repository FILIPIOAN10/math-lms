import { type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { LoginRedirect } from '@/components/LoginRedirect'
import { useAuth } from '@/context/AuthContext'
import { LoadingPage } from '@/components/LoadingCards'

export function ProtectedRoute({ children }: { children: ReactNode }) {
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

  return <>{children}</>
}
