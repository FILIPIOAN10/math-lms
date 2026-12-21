import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ uploadQuizPhoto: vi.fn(), deleteQuizPhoto: vi.fn() }))
const image = vi.hoisted(() => ({ shrinkImage: vi.fn((f: File) => Promise.resolve(f)) }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
vi.mock('@/lib/image', () => image)

import { useQuizPhotos, type PhotoCallbacks } from '@/lib/useQuizPhotos'

const callbacks = () => ({
  setBusy: vi.fn<PhotoCallbacks['setBusy']>(),
  setError: vi.fn<PhotoCallbacks['setError']>(),
  setFeedback: vi.fn<PhotoCallbacks['setFeedback']>(),
  failed: vi.fn<PhotoCallbacks['failed']>(() => 'Nu s-a putut trimite poza.'),
})
const photo = (bytes = 10) => new File([new Uint8Array(bytes)], 'p.jpg', { type: 'image/jpeg' })

describe('useQuizPhotos', () => {
  afterEach(() => vi.clearAllMocks())

  it('sends a shrunk photo, keeps the page list the server returns and shows a practice verdict', async () => {
    api.uploadQuizPhoto.mockResolvedValue({ photoIds: [1, 2], feedback: { correct: true, correctOptionId: null, solution: null } })
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(9, on))
    const file = photo()

    await act(() => result.current.upload(30, file))

    expect(image.shrinkImage).toHaveBeenCalledWith(file)
    expect(api.uploadQuizPhoto).toHaveBeenCalledWith(9, 30, file)
    expect(result.current.pagesOf(30)).toEqual([1, 2])
    expect(result.current.pagesOf(31)).toEqual([])
    expect(on.setFeedback).toHaveBeenCalledWith(30, { correct: true, correctOptionId: null, solution: null })
    expect(on.setBusy.mock.calls).toEqual([[30, true], [30, false]])
    expect(on.setError).toHaveBeenCalledWith(30, undefined)
  })

  it('refuses a photo still over 8 MB after shrinking, without sending it', async () => {
    image.shrinkImage.mockResolvedValueOnce(photo(8 * 1024 * 1024 + 1))
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(9, on))

    await act(() => result.current.upload(30, photo()))

    expect(api.uploadQuizPhoto).not.toHaveBeenCalled()
    expect(on.setError).toHaveBeenLastCalledWith(30, 'Poza e prea mare (maxim 8 MB).')
    expect(on.setBusy).toHaveBeenLastCalledWith(30, false)
  })

  it('a failed upload shows the page\'s message and leaves the pages as they were', async () => {
    const error = new Error('offline')
    api.uploadQuizPhoto.mockRejectedValue(error)
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(9, on))

    await act(() => result.current.upload(30, photo()))

    expect(on.failed).toHaveBeenCalledWith(error, true)
    expect(on.setError).toHaveBeenLastCalledWith(30, 'Nu s-a putut trimite poza.')
    expect(result.current.pagesOf(30)).toEqual([])
    expect(on.setBusy).toHaveBeenLastCalledWith(30, false)
  })

  it('takes one page off and keeps what the server says is left', async () => {
    api.deleteQuizPhoto.mockResolvedValue({ photoIds: [2] })
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(9, on))
    act(() => result.current.setPhotos({ 30: [1, 2] }))

    await act(() => result.current.removePhoto(30, 1))

    expect(api.deleteQuizPhoto).toHaveBeenCalledWith(9, 30, 1)
    expect(result.current.pagesOf(30)).toEqual([2])
  })

  it('a failed removal reports it as not an upload', async () => {
    const error = new Error('409')
    api.deleteQuizPhoto.mockRejectedValue(error)
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(9, on))

    await act(() => result.current.removePhoto(30, 1))

    expect(on.failed).toHaveBeenCalledWith(error, false)
  })

  it('does nothing before the attempt has started', async () => {
    const on = callbacks()
    const { result } = renderHook(() => useQuizPhotos(null, on))
    await act(() => result.current.upload(30, photo()))
    await act(() => result.current.removePhoto(30, 1))
    expect(api.uploadQuizPhoto).not.toHaveBeenCalled()
    expect(api.deleteQuizPhoto).not.toHaveBeenCalled()
    expect(on.setBusy).not.toHaveBeenCalled()
  })
})
