import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { flush, flushWhenHidden, FLUSH_MS, forgetUsage, MAX_EVENTS, track } from '@/lib/usage'
import { useTestLeft } from '@/lib/useTestLeft'

const fetchMock = vi.fn()
const sent = () => fetchMock.mock.calls.map(([, options]) => JSON.parse(options.body).events)

beforeEach(() => {
  vi.useFakeTimers()
  forgetUsage()
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  window.history.replaceState(null, '', '/capitole/7?x=secret')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('track', () => {
  it('gathers what happens and sends it together after 10 seconds, without the query of the address', () => {
    track('PAGE_VIEW')
    track('TUTOR_OPENED')
    vi.advanceTimersByTime(FLUSH_MS - 1)
    expect(fetchMock).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/usage', expect.objectContaining({ method: 'POST', keepalive: true }))
    expect(sent()).toEqual([[{ name: 'PAGE_VIEW', page: '/capitole/7' }, { name: 'TUTOR_OPENED', page: '/capitole/7' }]])

    vi.advanceTimersByTime(FLUSH_MS * 3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('never puts more in a request than the server takes', () => {
    for (let i = 0; i < MAX_EVENTS + 1; i++) track('PAGE_VIEW')
    flush()
    expect(sent().map((events) => events.length)).toEqual([MAX_EVENTS, 1])
  })

  it('drops what did not leave, without an error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    track('PAGE_VIEW')
    flush()
    vi.useRealTimers()
    await new Promise((resolve) => setTimeout(resolve, 10))
    flush()
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends what waits when the page is put away', () => {
    const stop = flushWhenHidden()
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    track('PAGE_VIEW')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    state.mockReturnValue('visible')
    track('PAGE_VIEW')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('useTestLeft', () => {
  const PAGE = '/quizzes/7/take'
  const LEFT = { name: 'TEST_LEFT', page: PAGE }

  it('counts a test left for another page, but not one handed in or not begun', () => {
    renderHook(() => useTestLeft(null, PAGE, { current: false })).unmount()
    renderHook(() => useTestLeft(50, PAGE, { current: true })).unmount()
    flush()
    expect(fetchMock).not.toHaveBeenCalled()

    renderHook(() => useTestLeft(50, PAGE, { current: false })).unmount()
    flush()
    expect(sent()).toEqual([[LEFT]])
  })

  it('counts a closed tab once, and sends it at once', () => {
    const { unmount } = renderHook(() => useTestLeft(50, PAGE, { current: false }))
    window.dispatchEvent(new Event('pagehide'))
    expect(sent()).toEqual([[LEFT]])
    unmount()
    flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
