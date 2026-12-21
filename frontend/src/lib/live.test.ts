import { describe, expect, it } from 'vitest'
import { formatCode, joinUrl, LIVE_COLORS, secondsLeft } from '@/lib/live'

describe('live helpers', () => {
  it('splits a six-digit code in two for the projector, leaves others alone', () => {
    expect(formatCode('482913')).toBe('482 913')
    expect(formatCode('12345')).toBe('12345')
  })

  it('the QR code opens the join page with the code filled in', () => {
    expect(joinUrl('https://math-lms.example', '482 913')).toBe('https://math-lms.example/live?cod=482%20913')
  })

  it('counts whole seconds up, never below zero, null without a deadline', () => {
    expect(secondsLeft(10_500, 10_000)).toBe(1)
    expect(secondsLeft(10_000, 10_000)).toBe(0)
    expect(secondsLeft(9_000, 10_000)).toBe(0)
    expect(secondsLeft(null, 10_000)).toBeNull()
    expect(secondsLeft(undefined, 10_000)).toBeNull()
  })

  it('each option has its own shape, so colour is never the only difference', () => {
    expect(new Set(LIVE_COLORS.map((c) => c.shape)).size).toBe(LIVE_COLORS.length)
  })
})
