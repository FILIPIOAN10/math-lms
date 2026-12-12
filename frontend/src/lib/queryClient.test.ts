import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { cacheGeneration, clearCached, readStored, retryOnce, writeStored } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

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

describe('readStored / writeStored', () => {
  it('lets a page with its own list state read and write its domain key, never across a clear', () => {
    const key = queryKeys.grading.queue('SUBMITTED')
    const since = cacheGeneration()
    writeStored(key, [1, 2], since)
    expect(readStored(key)).toEqual([1, 2])
    clearCached()
    writeStored(key, [3], since) // started before the sign-out
    expect(readStored(key)).toBeUndefined()
  })
})
