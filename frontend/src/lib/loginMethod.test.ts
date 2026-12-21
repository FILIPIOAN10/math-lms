import { afterEach, describe, expect, it, vi } from 'vitest'
import { readLoginMethod, saveLoginMethod } from '@/lib/loginMethod'

describe('loginMethod', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('opens on Google until a password sign-in is remembered', () => {
    expect(readLoginMethod()).toBe('google')
    saveLoginMethod('password')
    expect(readLoginMethod()).toBe('password')
    saveLoginMethod('google')
    expect(readLoginMethod()).toBe('google')
  })

  it('blocked storage means Google, and saving does not throw', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => saveLoginMethod('password')).not.toThrow()
    expect(readLoginMethod()).toBe('google')
  })
})
