import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import type { User } from '@/lib/api'
import { readReturnTo } from '@/lib/returnTo'

const auth = vi.hoisted(() => ({ value: { user: null as User | null, loading: false } }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }))

const student = (over: Partial<User> = {}): User => ({
  email: 'elev@scoala.ro', fullName: 'Elev', role: 'STUDENT', status: 'ACTIVE', ...over,
})

function renderAt(path = '/teme?filtru=azi') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>pagina de conectare</p>} />
        <Route path="/pending" element={<p>contul așteaptă</p>} />
        <Route path="/acord" element={<p>pagina acordului</p>} />
        <Route path="/teme" element={<ProtectedRoute><p>temele mele</p></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    auth.value = { user: null, loading: false }
  })

  it('shows the page to an active account', () => {
    auth.value.user = student()
    renderAt()
    expect(screen.getByText('temele mele')).toBeInTheDocument()
  })

  it('waits, without showing the page or leaving, while the session is being read', () => {
    auth.value.loading = true
    renderAt()
    expect(screen.queryByText('temele mele')).not.toBeInTheDocument()
    expect(screen.queryByText('pagina de conectare')).not.toBeInTheDocument()
  })

  it('sends a visitor to sign in and remembers the page they asked for', () => {
    renderAt('/teme?filtru=azi')
    expect(screen.getByText('pagina de conectare')).toBeInTheDocument()
    expect(readReturnTo()).toBe('/teme?filtru=azi')
  })

  it('sends a student whose account has no agreement yet to the page that asks for it', () => {
    auth.value.user = student({ consentNeeded: true })
    renderAt()
    expect(screen.getByText('pagina acordului')).toBeInTheDocument()
    expect(screen.queryByText('temele mele')).not.toBeInTheDocument()
  })

  it('sends an account that is not active yet to the waiting page', () => {
    auth.value.user = student({ status: 'PENDING_APPROVAL' })
    renderAt()
    expect(screen.getByText('contul așteaptă')).toBeInTheDocument()
    expect(screen.queryByText('temele mele')).not.toBeInTheDocument()
  })
})
