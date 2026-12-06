import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { useAnswerSync } from '@/lib/useAnswerSync'

describe('useAnswerSync', () => {
  afterEach(() => localStorage.clear())

  it('a refused answer keeps the hand-in from hearing "all sent" until a newer one gets through', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new ApiError(400, 'nu'))
      .mockResolvedValueOnce(null)
    const onRejected = vi.fn()
    const { result } = renderHook(() =>
      useAnswerSync({ attemptId: 77, send, onSaved: vi.fn(), onRejected }))

    act(() => result.current.enqueue(100, 1000))
    await waitFor(() => expect(onRejected).toHaveBeenCalledTimes(1))
    expect(onRejected.mock.calls[0][2]).toBe(false) // nothing newer was waiting
    expect(result.current.rejectedCount).toBe(1)
    await expect(result.current.flush(1000)).resolves.toBe(false)

    act(() => result.current.enqueue(100, 1001))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.pendingCount).toBe(0))
    expect(result.current.rejectedCount).toBe(0)
    await expect(result.current.flush(1000)).resolves.toBe(true)
  })

  it('a refused answer that a newer one replaced does not count, and the newer one is sent', async () => {
    let refuse: (e: unknown) => void = () => undefined
    const send = vi.fn()
      .mockImplementationOnce(() => new Promise((_, reject) => { refuse = reject }))
      .mockResolvedValueOnce(null)
    const onRejected = vi.fn()
    const { result } = renderHook(() =>
      useAnswerSync({ attemptId: 78, send, onSaved: vi.fn(), onRejected }))

    act(() => result.current.enqueue(100, 1000))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    act(() => result.current.enqueue(100, 1001)) // a newer choice while the first is on its way
    await act(async () => refuse(new ApiError(400, 'nu')))

    expect(onRejected.mock.calls[0][2]).toBe(true)
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    expect(send.mock.calls[1][0].optionId).toBe(1001)
    await waitFor(() => expect(result.current.pendingCount).toBe(0))
    await expect(result.current.flush(1000)).resolves.toBe(true)
  })
})
