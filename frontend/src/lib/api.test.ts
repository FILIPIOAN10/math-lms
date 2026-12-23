import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError, createQuiz, deleteQuizPhoto, listClasses, login, revealQuizHint, saveQuizAnswer, startQuizAttempt,
  submitQuizAttempt, uploadQuizPhoto,
} from '@/lib/api'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The URLs fetch was called with, in order, as "METHOD /path". */
function calls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(([url, init]) => `${(init?.method ?? 'GET').toUpperCase()} ${url}`)
}

describe('API client', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends one Idempotency-Key per hand-in and the same one again on a retry', async () => {
    sessionStorage.clear()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 502 })).mockResolvedValueOnce(json({ attemptId: 50 }))

    await expect(submitQuizAttempt(50)).rejects.toBeInstanceOf(ApiError)
    await submitQuizAttempt(50)

    const keys = fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get('Idempotency-Key'))
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    fetchMock.mockResolvedValueOnce(json({ attemptId: 51 }))
    await submitQuizAttempt(51)
    expect(new Headers(fetchMock.mock.calls[2][1]?.headers).get('Idempotency-Key')).not.toBe(keys[0])
  })

  it('returns the parsed body and sends the session cookies', async () => {
    fetchMock.mockResolvedValueOnce(json([{ id: 1, name: 'Clasa a 9-a', description: null }]))

    const classes = await listClasses()

    expect(classes).toHaveLength(1)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' })
  })

  it('turns a failed response into an ApiError carrying the status and the body', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Nu ai voie', { status: 403 }))

    await expect(listClasses()).rejects.toMatchObject({ status: 403, body: 'Nu ai voie' })
    await expect(Promise.reject(new ApiError(403, 'x'))).rejects.toBeInstanceOf(ApiError)
  })

  describe('CSRF double-submit', () => {
    it('echoes the XSRF-TOKEN cookie on writes', async () => {
      document.cookie = 'XSRF-TOKEN=token-123'
      fetchMock.mockResolvedValueOnce(json({ id: 1, title: 't', description: null, status: 'DRAFT' }))

      await createQuiz({ title: 'Test', description: null, schoolClassId: null, timeLimitMinutes: null, practiceAllowed: false, maxAttempts: null })

      const headers = fetchMock.mock.calls[0][1].headers as Headers
      expect(headers.get('X-XSRF-TOKEN')).toBe('token-123')
    })

    it('does not send it on reads', async () => {
      document.cookie = 'XSRF-TOKEN=token-123'
      fetchMock.mockResolvedValueOnce(json([]))

      await listClasses()

      const headers = fetchMock.mock.calls[0][1].headers as Headers
      expect(headers.has('X-XSRF-TOKEN')).toBe(false)
    })
  })

  describe('silent session refresh', () => {
    it('refreshes once on a 401 and replays the request', async () => {
      fetchMock
        .mockResolvedValueOnce(new Response('', { status: 401 })) // stale access cookie
        .mockResolvedValueOnce(new Response(null, { status: 204 })) // POST /auth/refresh
        .mockResolvedValueOnce(json([])) // the replay

      await expect(listClasses()).resolves.toEqual([])

      expect(calls(fetchMock)).toEqual(['GET /api/classes', 'POST /api/auth/refresh', 'GET /api/classes'])
    })

    it('gives up with the 401 when the refresh itself fails (the session is really over)', async () => {
      fetchMock
        .mockResolvedValueOnce(new Response('', { status: 401 }))
        .mockResolvedValueOnce(new Response('', { status: 401 })) // refresh refused

      await expect(listClasses()).rejects.toMatchObject({ status: 401 })
      expect(calls(fetchMock)).toEqual(['GET /api/classes', 'POST /api/auth/refresh'])
    })

    it('never refreshes for a wrong password: a 401 on login is the real answer', async () => {
      fetchMock.mockResolvedValueOnce(new Response('Invalid email or password', { status: 401 }))

      await expect(login('x@y.ro', 'gresita')).rejects.toMatchObject({ status: 401 })
      expect(calls(fetchMock)).toEqual(['POST /api/auth/login'])
    })

    it('shares ONE refresh between parallel requests (the server rotates the token on use)', async () => {
      let refreshCalls = 0
      let refreshed = false
      fetchMock.mockImplementation(async (url: string) => {
        if (url === '/api/auth/refresh') {
          refreshCalls++
          refreshed = true
          return new Response(null, { status: 204 })
        }
        // every data call is rejected with 401 until the session has been refreshed
        return refreshed ? json([]) : new Response('', { status: 401 })
      })

      await Promise.all([listClasses(), listClasses(), listClasses()])

      expect(refreshCalls).toBe(1)
      // 3 rejected + 1 refresh + 3 replays
      expect(fetchMock).toHaveBeenCalledTimes(7)
    })
  })

  describe('practice mode', () => {
    it('starts an attempt in the requested mode, a graded test by default', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(json({ attemptId: 1 }))) // a fresh Response per call

      await startQuizAttempt(7)
      await startQuizAttempt(7, 'PRACTICE')

      expect(calls(fetchMock)).toEqual([
        'POST /api/quiz/quizzes/7/attempts?mode=TEST',
        'POST /api/quiz/quizzes/7/attempts?mode=PRACTICE',
      ])
    })

    it('returns the feedback a practice answer comes back with', async () => {
      const feedback = { correct: false, correctOptionId: 42, solution: 'x = 2' }
      fetchMock.mockResolvedValueOnce(json(feedback))

      await expect(saveQuizAnswer(5, 6, 7)).resolves.toEqual(feedback)
    })

    it('returns null for a graded test: the server answers 204 and reveals nothing', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

      await expect(saveQuizAnswer(5, 6, 7)).resolves.toBeNull()
    })

    it("a photo comes back as the answer's pages, with the barem only in a practice (S2)", async () => {
      const feedback = { correct: null, correctOptionId: null, solution: 'barem' }
      fetchMock.mockResolvedValueOnce(json({ photoIds: [3], feedback: null }))
      fetchMock.mockResolvedValueOnce(json({ photoIds: [3, 4], feedback }))

      const photo = new File(['x'], 'p.jpg', { type: 'image/jpeg' })
      await expect(uploadQuizPhoto(5, 6, photo)).resolves.toEqual({ photoIds: [3], feedback: null })
      await expect(uploadQuizPhoto(5, 6, photo)).resolves.toEqual({ photoIds: [3, 4], feedback })
    })

    it('sends a page taken again with the photo it replaces', async () => {
      fetchMock.mockResolvedValueOnce(json({ photoIds: [3, 9], feedback: null }))
      fetchMock.mockResolvedValueOnce(json({ photoIds: [3, 9, 10], feedback: null }))
      const photo = new File(['x'], 'p.jpg', { type: 'image/jpeg' })

      await uploadQuizPhoto(5, 6, photo, 4)
      await uploadQuizPhoto(5, 6, photo)

      expect(calls(fetchMock)).toEqual([
        'POST /api/quiz/attempts/5/responses/6/photo?replaces=4',
        'POST /api/quiz/attempts/5/responses/6/photo',
      ])
    })

    it('takes one page off with a DELETE on its own address', async () => {
      fetchMock.mockResolvedValueOnce(json({ photoIds: [4], feedback: null }))

      await expect(deleteQuizPhoto(5, 6, 3)).resolves.toEqual({ photoIds: [4], feedback: null })
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toContain('/api/quiz/attempts/5/responses/6/photos/3')
      expect(init.method).toBe('DELETE')
    })
  })

  describe('hints', () => {
    it('reveals hint N of an item with a PUT and returns it', async () => {
      const hint = { number: 2, text: 'Imparte la coeficient', total: 3 }
      fetchMock.mockResolvedValueOnce(json(hint))

      await expect(revealQuizHint(50, 100, 2)).resolves.toEqual(hint)

      expect(calls(fetchMock)).toEqual(['PUT /api/quiz/attempts/50/items/100/hints/2'])
    })

    it('surfaces the server refusal, e.g. hints asked for in a graded test', async () => {
      fetchMock.mockResolvedValueOnce(new Response('Indiciile sunt disponibile doar la exersare', { status: 400 }))

      await expect(revealQuizHint(50, 100, 1)).rejects.toMatchObject({ status: 400 })
    })
  })
})
