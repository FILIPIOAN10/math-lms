import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ reportFocusLost: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { useFocusMode } from '@/lib/useFocusMode'

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useFocusMode', () => {
  afterEach(() => {
    setVisibility('visible')
    vi.clearAllMocks()
  })

  it('counts each time the student leaves the tab and tells the server, never when coming back', () => {
    api.reportFocusLost.mockResolvedValue(undefined)
    const { result } = renderHook(() => useFocusMode(42))
    act(() => setVisibility('hidden'))
    act(() => setVisibility('visible'))
    act(() => setVisibility('hidden'))
    expect(result.current).toBe(2)
    expect(api.reportFocusLost).toHaveBeenCalledTimes(2)
    expect(api.reportFocusLost).toHaveBeenCalledWith(42)
  })

  it('a failed report still counts and does not throw', async () => {
    api.reportFocusLost.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() => useFocusMode(42))
    await act(async () => setVisibility('hidden'))
    expect(result.current).toBe(1)
  })

  it('asks before the tab closes while the test runs', () => {
    renderHook(() => useFocusMode(42))
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('without a running test nothing is counted and closing the tab is not stopped', () => {
    const { result } = renderHook(() => useFocusMode(null))
    act(() => setVisibility('hidden'))
    expect(result.current).toBe(0)
    expect(api.reportFocusLost).not.toHaveBeenCalled()
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('stops listening once the test is handed in (attempt id back to null)', () => {
    const { result, rerender } = renderHook(({ id }) => useFocusMode(id), { initialProps: { id: 42 as number | null } })
    rerender({ id: null })
    act(() => setVisibility('hidden'))
    expect(result.current).toBe(0)
    expect(api.reportFocusLost).not.toHaveBeenCalled()
  })
})
