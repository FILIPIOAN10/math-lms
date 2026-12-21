import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type StartedAttemptDto } from '@/lib/api'
import { useAttemptTimer } from '@/lib/useAttemptTimer'

const SERVER_NOW = '2026-12-21T10:00:00Z'
const attempt = (deadlineInSeconds: number | null): StartedAttemptDto => ({
  attemptId: 5,
  status: 'IN_PROGRESS',
  quiz: {} as StartedAttemptDto['quiz'],
  answers: [],
  deadlineAt: deadlineInSeconds === null ? null : new Date(Date.parse(SERVER_NOW) + deadlineInSeconds * 1000).toISOString(),
  serverNow: SERVER_NOW,
  mode: 'TEST',
  revealedHints: [],
})

describe('useAttemptTimer', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'] }))
  afterEach(() => vi.useRealTimers())

  it('calls onTimeUp once when the countdown reaches zero, with the latest callback', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const timed = attempt(3)
    const { result, rerender } = renderHook(({ cb }) => useAttemptTimer(timed, cb), { initialProps: { cb: first } })
    act(() => result.current.markReceived())
    rerender({ cb: latest }) // the page re-rendered with a new closure before the time ran out

    act(() => vi.advanceTimersByTime(2000))
    expect(latest).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(2000))
    expect(result.current.timeUp).toBe(true)
    expect(latest).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(5000)) // still zero: not called again
    expect(latest).toHaveBeenCalledTimes(1)
  })

  it('an untimed attempt has no clock and never runs out', () => {
    const onTimeUp = vi.fn()
    const { result } = renderHook(() => useAttemptTimer(attempt(null), onTimeUp))
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.timeLeft).toBeNull()
    expect(onTimeUp).not.toHaveBeenCalled()
  })

  it('a 409 means "time is up" only on a timed attempt whose countdown is over', () => {
    const conflict = new ApiError(409, '')
    const timed = renderHook(() => useAttemptTimer(attempt(2), vi.fn()))
    act(() => timed.result.current.markReceived())
    expect(timed.result.current.isTimeUpConflict(conflict)).toBe(false) // two tabs saving at once, time still left
    act(() => vi.advanceTimersByTime(3000))
    expect(timed.result.current.isTimeUpConflict(conflict)).toBe(true)
    expect(timed.result.current.isTimeUpConflict(new ApiError(400, ''))).toBe(false)
    expect(timed.result.current.isTimeUpConflict(new Error('offline'))).toBe(false)

    const untimed = renderHook(() => useAttemptTimer(attempt(null), vi.fn()))
    expect(untimed.result.current.isTimeUpConflict(conflict)).toBe(false)
  })
})
