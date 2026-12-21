import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type SavedAnswerDto, type StartedAttemptDto } from '@/lib/api'
import { clearToasts, readToasts } from '@/lib/toast'

const api = vi.hoisted(() => ({ saveQuizAnswer: vi.fn(), revealQuizHint: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { useQuizAnswers } from '@/lib/useQuizAnswers'

let nextAttempt = 500
const startedAttempt = (over: Partial<StartedAttemptDto> = {}): StartedAttemptDto => ({
  attemptId: nextAttempt++,
  status: 'IN_PROGRESS',
  quiz: {} as StartedAttemptDto['quiz'],
  answers: [],
  deadlineAt: null,
  serverNow: '2026-12-21T10:00:00Z',
  mode: 'TEST',
  revealedHints: [],
  ...over,
})
const saved = (over: Partial<SavedAnswerDto>): SavedAnswerDto => ({
  itemId: 1, selectedOptionId: null, photoUploaded: false, feedback: null, photoIds: [], ...over,
})

function setup(attempt: StartedAttemptDto, practice = false) {
  const onSendFailed = vi.fn()
  const onRejected = vi.fn()
  const hook = renderHook(() => useQuizAnswers({ attempt, practice, onSendFailed, onRejected }))
  return { ...hook, onSendFailed, onRejected }
}

describe('useQuizAnswers', () => {
  afterEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    clearToasts()
  })

  it('a grilă choice shows at once and is sent with the confidence the student gave', async () => {
    api.saveQuizAnswer.mockResolvedValue(null)
    const attempt = startedAttempt()
    const { result } = setup(attempt)

    act(() => result.current.rate(10, 'SURE')) // said before choosing: waits for the choice
    expect(api.saveQuizAnswer).not.toHaveBeenCalled()
    act(() => result.current.choose(10, 100))
    expect(result.current.selected[10]).toBe(100)

    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1))
    const [attemptId, itemId, optionId, , confidence] = api.saveQuizAnswer.mock.calls[0]
    expect([attemptId, itemId, optionId, confidence]).toEqual([attempt.attemptId, 10, 100, 'SURE'])
  })

  it('a refused choice puts the radio back to what the server has and shows the error', async () => {
    api.saveQuizAnswer.mockResolvedValueOnce(null).mockRejectedValueOnce(new ApiError(400, ''))
    const { result, onRejected } = setup(startedAttempt())

    act(() => result.current.choose(10, 100))
    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.sync.pendingCount).toBe(0))
    act(() => result.current.choose(10, 101))

    await waitFor(() => expect(onRejected).toHaveBeenCalledTimes(1))
    expect(result.current.selected[10]).toBe(100)
    expect(result.current.itemErrors[10]).toBeTruthy()
  })

  it('a refused first choice clears the radio (nothing was ever confirmed)', async () => {
    api.saveQuizAnswer.mockRejectedValueOnce(new ApiError(400, ''))
    const { result, onRejected } = setup(startedAttempt())
    act(() => result.current.choose(10, 100))
    await waitFor(() => expect(onRejected).toHaveBeenCalled())
    expect(result.current.selected[10]).toBeUndefined()
  })

  it('a failed send is reported so the page can notice a lost session', async () => {
    const offline = new TypeError('Failed to fetch')
    api.saveQuizAnswer.mockRejectedValue(offline)
    const { result, onSendFailed } = setup(startedAttempt())
    act(() => result.current.choose(10, 100))
    await waitFor(() => expect(onSendFailed).toHaveBeenCalledWith(offline))
    expect(result.current.selected[10]).toBe(100) // the choice waits on the device, it is not lost
  })

  it('in a test a typed number is sent once after the pause, trimmed', async () => {
    api.saveQuizAnswer.mockResolvedValue(null)
    const attempt = startedAttempt()
    const { result } = setup(attempt)

    act(() => result.current.typeNumber(20, '1'))
    act(() => result.current.typeNumber(20, '12 '))
    expect(result.current.numbers[20]).toBe('12 ')
    expect(api.saveQuizAnswer).not.toHaveBeenCalled()

    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(api.saveQuizAnswer.mock.calls[0].slice(0, 3)).toEqual([attempt.attemptId, 20, '12'])
  })

  it('in a practice a number goes only on "Verifică", and the same number asked again still goes', async () => {
    api.saveQuizAnswer.mockResolvedValue({ correct: true })
    const { result } = setup(startedAttempt({ mode: 'PRACTICE' }), true)

    act(() => result.current.typeNumber(20, '7'))
    await new Promise((r) => setTimeout(r, 1000))
    expect(api.saveQuizAnswer).not.toHaveBeenCalled()

    act(() => result.current.checkNumber(20))
    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.feedback[20]).toEqual({ correct: true }))

    act(() => result.current.checkNumber(20))
    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(2))
  })

  it('an open problem sends all its typed results after the pause, and not again when nothing changed', async () => {
    api.saveQuizAnswer.mockResolvedValue(null)
    const { result } = setup(startedAttempt())

    act(() => result.current.typePartResult(30, 7, ' 12 '))
    act(() => result.current.typePartResult(30, 8, ''))
    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(api.saveQuizAnswer.mock.calls[0][2]).toEqual({ 7: '12' }) // a blank box is no result

    act(() => result.current.commitPartResults(30, { 7: '12', 8: '  ' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.saveQuizAnswer).toHaveBeenCalledTimes(1)
  })

  it('restore puts back the server\'s answers, then what waits on this device, and says so', async () => {
    const attempt = startedAttempt({
      deadlineAt: '2026-12-21T11:00:00Z',
      answers: [
        saved({ itemId: 1, selectedOptionId: 11, confidence: 'GUESS', feedback: { correct: false } as SavedAnswerDto['feedback'] }),
        saved({ itemId: 2, numericAnswer: '3,5' }),
        saved({ itemId: 3, partAnswers: { 7: '12' } }),
      ],
      revealedHints: [{ itemId: 1, hints: ['Desenează figura'] }] as StartedAttemptDto['revealedHints'],
    })
    localStorage.setItem(`mathlms:pending:${attempt.attemptId}`, JSON.stringify({
      clientId: 'c', seq: 5, pending: [{ itemId: 4, optionId: 44, confidence: 'SURE', seq: 5 }],
    }))
    api.saveQuizAnswer.mockReturnValue(new Promise(() => undefined)) // the waiting answer stays on its way
    const { result } = setup(attempt)

    act(() => result.current.restore(attempt))

    expect(result.current.selected).toEqual({ 1: 11, 4: 44 })
    expect(result.current.confidence).toEqual({ 1: 'GUESS', 4: 'SURE' })
    expect(result.current.numbers).toEqual({ 2: '3,5' })
    expect(result.current.partResults).toEqual({ 3: { 7: '12' } })
    expect(result.current.feedback[1]).toEqual({ correct: false })
    expect(result.current.hints).toEqual({ 1: ['Desenează figura'] })
    const messages = readToasts().map((t) => t.message)
    expect(messages).toContain('Am recuperat răspunsurile tale. Timpul a continuat să curgă.')
    expect(messages).toContain('1 răspuns se va trimite când revine internetul.')
  })

  it('restore of a fresh attempt says nothing', () => {
    const attempt = startedAttempt()
    const { result } = setup(attempt)
    act(() => result.current.restore(attempt))
    expect(readToasts()).toHaveLength(0)
  })

  it('a hint is kept in its place; a failed one shows on the item', async () => {
    api.revealQuizHint.mockResolvedValueOnce({ number: 2, text: 'A doua' }).mockRejectedValueOnce(new ApiError(429, ''))
    const { result } = setup(startedAttempt({ mode: 'PRACTICE' }), true)

    await act(() => result.current.askHint(10, 2))
    expect(result.current.hints[10]).toEqual([undefined, 'A doua'])
    expect(result.current.hintBusy[10]).toBe(false)

    await act(() => result.current.askHint(10, 3))
    expect(result.current.itemErrors[10]).toBeTruthy()
    expect(result.current.hintBusy[10]).toBe(false)
  })

  it('a number still in its pause is sent when the page closes', async () => {
    api.saveQuizAnswer.mockResolvedValue(null)
    const { result, unmount } = setup(startedAttempt())
    act(() => result.current.typeNumber(20, '9'))
    unmount()
    await waitFor(() => expect(api.saveQuizAnswer).toHaveBeenCalled())
    expect(api.saveQuizAnswer.mock.calls[0][2]).toBe('9')
  })
})
