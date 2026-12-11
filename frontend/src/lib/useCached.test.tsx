import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { markAllStale } from '@/lib/queryClient'
import { cacheGeneration, clearCached, readCached, useCached, writeCached } from '@/lib/useCached'

afterEach(() => clearCached())

describe('useCached', () => {
  it('shows what the first visit loaded at once on the second, and does not ask again while it is fresh', async () => {
    const first = renderHook(() => useCached('quizzes:1', () => Promise.resolve(['a'])))
    await waitFor(() => expect(first.result.current.data).toEqual(['a']))
    first.unmount()

    const load = vi.fn(() => Promise.resolve(['a', 'b']))
    const second = renderHook(() => useCached('quizzes:1', load))
    expect(second.result.current.data).toEqual(['a'])
    await act(async () => undefined)
    expect(load).not.toHaveBeenCalled() // loaded under 30 s ago (lib/queryClient)
  })

  it('after a save anywhere, shows the old copy at once and refreshes it', async () => {
    const first = renderHook(() => useCached('quizzes:1', () => Promise.resolve(['a'])))
    expect(first.result.current.data).toBeNull()
    await waitFor(() => expect(first.result.current.data).toEqual(['a']))
    first.unmount()
    markAllStale() // what apiFetch does after a POST, PUT or DELETE

    let resolve!: (v: string[]) => void
    const second = renderHook(() => useCached('quizzes:1', () => new Promise<string[]>((r) => { resolve = r })))
    expect(second.result.current.data).toEqual(['a']) // no skeleton on the way back
    await act(async () => resolve(['a', 'b']))
    expect(second.result.current.data).toEqual(['a', 'b'])
  })

  it('keeps each key apart', async () => {
    const one = renderHook(() => useCached('quizzes:1', () => Promise.resolve(1)))
    await waitFor(() => expect(one.result.current.data).toBe(1))
    const two = renderHook(() => useCached('quizzes:2', () => new Promise<number>(() => undefined)))
    expect(two.result.current.data).toBeNull()
  })

  it('forgets everything on clearCached, also a load still on its way', async () => {
    const done = renderHook(() => useCached('home', () => Promise.resolve('mine')))
    await waitFor(() => expect(done.result.current.data).toBe('mine'))
    done.unmount()
    markAllStale()

    let late!: (v: string) => void
    const pending = renderHook(() => useCached('home', () => new Promise<string>((r) => { late = r })))
    clearCached() // sign-out while the refresh is still on its way
    await act(async () => late('mine, late'))
    pending.unmount()

    const next = renderHook(() => useCached('home', () => new Promise<string>(() => undefined)))
    expect(next.result.current.data).toBeNull()
  })

  it('keeps the data and reports the error when a refresh fails; reload() asks again', async () => {
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce('again')
    const { result } = renderHook(() => useCached('k', load))
    await waitFor(() => expect(result.current.data).toBe('ok'))
    await act(() => result.current.reload())
    expect(result.current.data).toBe('ok')
    expect(result.current.error).toBeInstanceOf(Error)
    await act(() => result.current.reload())
    expect(result.current.data).toBe('again')
    expect(result.current.error).toBeNull()
  })

  it('says the data is stale when a refresh fails after a first load, and keeps the data', async () => {
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('down'))
    const { result } = renderHook(() => useCached('stale', load))
    await waitFor(() => expect(result.current.data).toBe('ok'))
    expect(result.current.stale).toBe(false)
    await act(() => result.current.reload())
    expect(result.current.stale).toBe(true)
    expect(result.current.data).toBe('ok')
  })

  it('is not stale when the very first load fails (that is an error, not old data)', async () => {
    const { result } = renderHook(() => useCached('first', () => Promise.reject(new Error('down'))))
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error))
    expect(result.current.stale).toBe(false)
  })

  it('update() changes the stored copy too, so the next visit shows the change before the server answers', async () => {
    const first = renderHook(() => useCached('list', () => Promise.resolve([1])))
    await waitFor(() => expect(first.result.current.data).toEqual([1]))
    await act(async () => first.result.current.update((l) => [...l, 2]))
    expect(first.result.current.data).toEqual([1, 2])
    first.unmount()

    const second = renderHook(() => useCached('list', () => new Promise<number[]>(() => undefined)))
    expect(second.result.current.data).toEqual([1, 2])
  })

  it('does nothing without a key', () => {
    const load = vi.fn(() => Promise.resolve(1))
    const { result } = renderHook(() => useCached(null, load))
    expect(result.current.data).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('lets a page with its own list state read and write the same store, never across a clear', () => {
    const since = cacheGeneration()
    writeCached('grading:SUBMITTED', [1, 2], since)
    expect(readCached('grading:SUBMITTED')).toEqual([1, 2])
    clearCached()
    writeCached('grading:SUBMITTED', [3], since) // started before the sign-out
    expect(readCached('grading:SUBMITTED')).toBeUndefined()
  })
})
