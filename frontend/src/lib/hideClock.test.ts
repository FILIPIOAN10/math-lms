import { afterEach, describe, expect, it, vi } from 'vitest'
import { HIDE_CLOCK_KEY, readHideClock, saveHideClock } from '@/lib/hideClock'

describe('hideClock', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.removeItem(HIDE_CLOCK_KEY)
  })

  it('shows the clock until the student hides it, and remembers it on this device', () => {
    expect(readHideClock()).toBe(false)
    saveHideClock(true)
    expect(readHideClock()).toBe(true)
    saveHideClock(false)
    expect(localStorage.getItem(HIDE_CLOCK_KEY)).toBeNull()
  })

  it('shows the clock when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => saveHideClock(true)).not.toThrow()
    expect(readHideClock()).toBe(false)
  })
})
