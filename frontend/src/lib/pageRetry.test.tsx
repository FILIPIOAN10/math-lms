import { render } from '@testing-library/react'
import { useContext } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PageRetryContext } from '@/lib/pageRetry'

describe('PageRetryContext', () => {
  it('outside AppShell a retry reloads the whole app', () => {
    const reload = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } })
    let retry: () => void = () => undefined
    function Probe() {
      retry = useContext(PageRetryContext)
      return null
    }
    render(<Probe />)
    retry()
    expect(reload).toHaveBeenCalled()
    Object.defineProperty(window, 'location', { configurable: true, value: original })
  })
})
