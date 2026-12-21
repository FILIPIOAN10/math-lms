import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AiProposal } from '@/lib/api'

const api = vi.hoisted(() => ({ getAiGradingSettings: vi.fn(), getAiProposals: vi.fn(), requestAiProposal: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { useAiProposals } from '@/lib/useAiProposals'

const proposal = (itemId: number, status: AiProposal['status'], points: number | null = null): AiProposal => ({
  itemId, status, points, parts: [], reason: null, confidence: null, error: null,
})

describe('useAiProposals', () => {
  afterEach(() => vi.resetAllMocks())

  it('loads nothing when AI grading is off', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: false })
    const { result } = renderHook(() => useAiProposals(7, 10, vi.fn()))
    await waitFor(() => expect(api.getAiGradingSettings).toHaveBeenCalled())
    expect(result.current.aiOn).toBe(false)
    expect(api.getAiProposals).not.toHaveBeenCalled()
  })

  it('loads the paper\'s proposals by question and follows them while the AI works', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals
      .mockResolvedValueOnce([proposal(1, 'RUNNING'), proposal(2, 'DONE', 3)])
      .mockResolvedValueOnce([proposal(1, 'DONE', 5), proposal(2, 'DONE', 3)])
    const { result } = renderHook(() => useAiProposals(7, 10, vi.fn()))

    await waitFor(() => expect(result.current.proposals[2]?.points).toBe(3))
    await waitFor(() => expect(result.current.proposals[1]?.status).toBe('DONE'))
    expect(api.getAiProposals).toHaveBeenCalledWith(7)
    await new Promise((r) => setTimeout(r, 40))
    expect(api.getAiProposals).toHaveBeenCalledTimes(2) // all done: no more polling
  })

  it('a failed load says so, retries by itself at most three times, and "Reîncearcă" starts again', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals.mockRejectedValue(new ApiError(503, ''))
    const { result } = renderHook(() => useAiProposals(7, 5, vi.fn()))

    await waitFor(() => expect(result.current.proposalError).toMatch(/^Propunerile AI nu s-au încărcat\./))
    await waitFor(() => expect(api.getAiProposals).toHaveBeenCalledTimes(3))
    await new Promise((r) => setTimeout(r, 40))
    expect(api.getAiProposals).toHaveBeenCalledTimes(3)

    api.getAiProposals.mockResolvedValue([])
    act(() => result.current.refreshProposals())
    await waitFor(() => expect(api.getAiProposals).toHaveBeenCalledTimes(4))
    await waitFor(() => expect(result.current.proposalError).toBeNull())
  })

  it('a refusal (4xx) is not retried', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals.mockRejectedValue(new ApiError(403, ''))
    const { result } = renderHook(() => useAiProposals(7, 5, vi.fn()))
    await waitFor(() => expect(result.current.proposalError).not.toBeNull())
    await new Promise((r) => setTimeout(r, 40))
    expect(api.getAiProposals).toHaveBeenCalledTimes(1)
  })

  it('asking for a proposal shows it queued and follows it', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals.mockResolvedValueOnce([]).mockResolvedValue([proposal(4, 'DONE', 2)])
    api.requestAiProposal.mockResolvedValue(proposal(4, 'QUEUED'))
    const { result } = renderHook(() => useAiProposals(7, 5, vi.fn()))
    await waitFor(() => expect(api.getAiProposals).toHaveBeenCalledTimes(1))

    await act(() => result.current.askAi(4))
    expect(api.requestAiProposal).toHaveBeenCalledWith(7, 4)
    await waitFor(() => expect(result.current.proposals[4]?.status).toBe('DONE'))
  })

  it('an answer that comes back after the teacher moved to another paper is dropped, error included', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals.mockResolvedValue([])
    let fail: (e: unknown) => void = () => undefined
    api.requestAiProposal.mockReturnValue(new Promise((_, reject) => { fail = reject }))
    const onError = vi.fn()
    const { result, rerender } = renderHook(({ paper }) => useAiProposals(paper, 5, onError), { initialProps: { paper: 7 } })

    let asked: Promise<void> = Promise.resolve()
    act(() => { asked = result.current.askAi(4) })
    rerender({ paper: 8 })
    await act(async () => {
      fail(new ApiError(429, ''))
      await asked
    })
    expect(onError).not.toHaveBeenCalled()
  })

  it('a failed request on the open paper goes to onError', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: false })
    api.requestAiProposal.mockRejectedValue(new ApiError(429, ''))
    const onError = vi.fn()
    const { result } = renderHook(() => useAiProposals(7, 5, onError))
    await act(() => result.current.askAi(4))
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('clearProposals forgets them', async () => {
    api.getAiGradingSettings.mockResolvedValue({ enabled: true })
    api.getAiProposals.mockResolvedValue([proposal(1, 'DONE', 1)])
    const { result } = renderHook(() => useAiProposals(7, 5, vi.fn()))
    await waitFor(() => expect(result.current.proposals[1]).toBeDefined())
    act(() => result.current.clearProposals())
    expect(result.current.proposals).toEqual({})
  })
})
