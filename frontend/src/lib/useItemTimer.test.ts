import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const addAttemptTime = vi.fn((_attemptId: number, _seconds: Record<number, number>) => Promise.resolve())
vi.mock('@/lib/api', () => ({ addAttemptTime: (a: number, s: Record<number, number>) => addAttemptTime(a, s) }))

import { useItemTimer } from '@/lib/useItemTimer'

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useItemTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
    addAttemptTime.mockClear()
    setVisibility('visible')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the seconds of the question in view every 30 s', async () => {
    renderHook(() => useItemTimer(7, 11))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })

    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 30 })
  })

  it('counts each question separately when the student moves on', async () => {
    const { rerender } = renderHook(({ item }) => useItemTimer(7, item), { initialProps: { item: 11 } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    rerender({ item: 12 })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })

    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 10, 12: 20 })
  })

  it('stops counting while the page is hidden and sends what it had', async () => {
    renderHook(() => useItemTimer(7, 11))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })

    act(() => setVisibility('hidden'))
    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 5 })
    addAttemptTime.mockClear()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000) // hidden: two flushes, nothing counted
    })
    expect(addAttemptTime).not.toHaveBeenCalled()

    act(() => setVisibility('visible')) // at 65 s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25_000) // the next 30-second flush, at 90 s
    })
    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 25 })
  })

  it('the returned function sends at once, and a second call has nothing left to send', async () => {
    const { result } = renderHook(() => useItemTimer(7, 11))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000)
    })

    await act(async () => {
      await result.current()
      await result.current()
    })

    expect(addAttemptTime).toHaveBeenCalledTimes(1)
    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 4 })
  })

  it('sends what is left when the page is left, then does nothing', async () => {
    const { result, unmount } = renderHook(() => useItemTimer(7, 11))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })

    unmount()
    expect(addAttemptTime).toHaveBeenCalledWith(7, { 11: 3 })

    await result.current() // after leaving: a no-op
    expect(addAttemptTime).toHaveBeenCalledTimes(1)
  })

  it('a failed send is only a lost statistic', async () => {
    addAttemptTime.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useItemTimer(7, 11))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    await expect(result.current()).resolves.toBeUndefined()
  })

  it('is off without an attempt', async () => {
    const { result } = renderHook(() => useItemTimer(null, 11))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
      await result.current()
    })

    expect(addAttemptTime).not.toHaveBeenCalled()
  })
})
