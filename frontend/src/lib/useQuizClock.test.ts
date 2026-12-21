import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearToasts, readToasts, subscribeToasts } from '@/lib/toast'
import { timerTone, useQuizClock } from '@/lib/useQuizClock'

const SERVER_NOW = '2026-12-21T10:00:00Z'
const deadlineIn = (seconds: number) => new Date(Date.parse(SERVER_NOW) + seconds * 1000).toISOString()

describe('timerTone', () => {
  it('is calm above ten minutes, amber in the last ten, red in the last one', () => {
    expect(timerTone(601)).toBe('normal')
    expect(timerTone(600)).toBe('warning')
    expect(timerTone(61)).toBe('warning')
    expect(timerTone(60)).toBe('danger')
    expect(timerTone(0)).toBe('danger')
  })
})

describe('useQuizClock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'] })
    clearToasts()
  })
  afterEach(() => {
    vi.useRealTimers()
    clearToasts()
  })

  it('without a deadline there is no clock and nothing ticks', () => {
    const { result } = renderHook(() => useQuizClock(null, null, 0))
    expect(result.current.timeLeft).toBeNull()
    expect(result.current.timeUp).toBe(false)
    expect(result.current.tone).toBe('normal')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('counts down once a second from the server time, not the device clock', () => {
    const receivedAt = performance.now()
    const { result } = renderHook(() => useQuizClock(deadlineIn(15 * 60), SERVER_NOW, receivedAt))
    expect(result.current.timeLeft).toBe(15 * 60)
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.timeLeft).toBe(15 * 60 - 3)
    expect(result.current.tone).toBe('normal')
  })

  it('turns amber, then red, with one toast per step, and stops at zero', () => {
    const shown: string[] = []
    const unsubscribe = subscribeToasts(() => {
      const last = readToasts().at(-1)
      if (last && !shown.includes(`${last.id}:${last.message}`)) shown.push(`${last.id}:${last.message}`)
    })
    const receivedAt = performance.now()
    const { result } = renderHook(() => useQuizClock(deadlineIn(10 * 60 + 2), SERVER_NOW, receivedAt))
    expect(shown).toHaveLength(0)

    act(() => vi.advanceTimersByTime(3000))
    expect(result.current.tone).toBe('warning')
    expect(shown.map((s) => s.split(':')[1])).toEqual(['Mai ai mai puțin de 10 minute.'])

    act(() => vi.advanceTimersByTime(60_000)) // still amber: no second warning
    expect(shown).toHaveLength(1)

    act(() => vi.advanceTimersByTime(8 * 60 * 1000 + 5000)) // 54 s left
    expect(result.current.tone).toBe('danger')
    expect(shown.map((s) => s.split(':')[1])).toEqual(['Mai ai mai puțin de 10 minute.', 'Mai ai mai puțin de un minut.'])

    act(() => vi.advanceTimersByTime(120_000))
    expect(result.current.timeLeft).toBe(0)
    expect(result.current.timeUp).toBe(true)
    expect(shown).toHaveLength(2) // reaching zero is not a third toast
    unsubscribe()
  })

  it('a deadline already past is time up at once', () => {
    const { result } = renderHook(() => useQuizClock(deadlineIn(-5), SERVER_NOW, performance.now()))
    expect(result.current.timeLeft).toBe(0)
    expect(result.current.timeUp).toBe(true)
  })
})
