import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { retryOnce } from '@/lib/queryClient'

describe('retryOnce', () => {
  it('tries once more after a server or network failure', () => {
    expect(retryOnce(0, new ApiError(500, 'Eroare'))).toBe(true)
    expect(retryOnce(0, new ApiError(502, ''))).toBe(true)
    expect(retryOnce(0, new TypeError('Failed to fetch'))).toBe(true)
  })

  it('never asks again for what the server refused: switched off, not allowed, not found, signed out', () => {
    expect(retryOnce(0, new ApiError(403, 'Funcția e oprită.'))).toBe(false)
    expect(retryOnce(0, new ApiError(404, ''))).toBe(false)
    expect(retryOnce(0, new ApiError(401, ''))).toBe(false)
  })

  it('stops after one more try', () => {
    expect(retryOnce(1, new ApiError(500, 'Eroare'))).toBe(false)
  })
})
