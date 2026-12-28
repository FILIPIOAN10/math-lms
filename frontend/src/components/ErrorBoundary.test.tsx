import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { reportClientError } from '@/lib/clientErrors'
import { reloadState } from '@/lib/staleBuild'

vi.mock('@/lib/clientErrors', () => ({ reportClientError: vi.fn() }))

function Boom(): never {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  it('renders its children when nothing fails', () => {
    render(<ErrorBoundary><p>pagina</p></ErrorBoundary>)

    expect(screen.getByText('pagina')).toBeInTheDocument()
  })

  it('shows a way out instead of a white page when a child crashes', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}) // React and the boundary both log it

    render(<ErrorBoundary><Boom /></ErrorBoundary>)

    expect(screen.getByRole('alert')).toHaveTextContent('Ceva n-a mers pe această pagină')
    expect(screen.getByRole('button', { name: 'Reîncarcă' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Acasă' })).toHaveAttribute('href', '/')
    expect(reportClientError).toHaveBeenCalledWith('RENDER', expect.objectContaining({ message: 'boom' }))
    quiet.mockRestore()
  })

  it('says a new version is loading, not that something broke, while the page reloads for it', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    reloadState.forNewBuild = true
    try {
      render(<ErrorBoundary><Boom /></ErrorBoundary>)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Aplicația s-a actualizat')
      // should the reload be held up (a "leave this page?" question), the way out is still there
      expect(screen.getByRole('button', { name: 'Reîncarcă' })).toBeInTheDocument()
    } finally {
      reloadState.forNewBuild = false
      quiet.mockRestore()
    }
  })
})
