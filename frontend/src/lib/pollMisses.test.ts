import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { POLL_MISSES, pollAgain } from '@/lib/pollMisses'

describe('pollAgain', () => {
  it('waits out a lost connection or a 5xx a few times, then gives up', () => {
    expect(pollAgain(new TypeError('Failed to fetch'), 1)).toBe(true)
    expect(pollAgain(new ApiError(503, 'down'), POLL_MISSES - 1)).toBe(true)
    expect(pollAgain(new TypeError('Failed to fetch'), POLL_MISSES)).toBe(false)
  })

  it('stops at once on a refusal', () => {
    expect(pollAgain(new ApiError(404, 'gone'), 1)).toBe(false)
  })
})
