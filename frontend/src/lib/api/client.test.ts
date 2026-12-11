import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError, attemptsInProgress, del, disableTwoFactor, enableTwoFactor, forgotPassword, getCurrentUser,
  getTwoFactorStatus, handedInAttempts, keepSessionAlive, login, logout, previewInvite, putJson,
  regenerateRecoveryCodes, register, resetPassword, startTwoFactorSetup, verifyEmail, verifyTwoFactor,
} from '@/lib/api/client'
import { queryClient } from '@/lib/queryClient'

/** What lib/api.test.ts does not reach: network errors, the refusal headers and the small auth calls. */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('API client (auth and edge cases)', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function lastCall(): [string, RequestInit] {
    return fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [string, RequestInit]
  }

  describe('the query cache after a save (lib/queryClient)', () => {
    const stored = () => queryClient.getQueryState(['quizzes', 'list'])?.isInvalidated

    beforeEach(() => queryClient.setQueryData(['quizzes', 'list'], ['Fracții']))

    it('marks every stored answer old after a successful write, without fetching it', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))
      await putJson('/admin/quizzes/1', { title: 'Fracții' })

      expect(stored()).toBe(true)
      expect(queryClient.getQueryData(['quizzes', 'list'])).toEqual(['Fracții']) // still shown at once
    })

    it('leaves it alone after a read, a refused write or the keep-alive ping', async () => {
      fetchMock.mockResolvedValueOnce(json({ id: 1 }))
      await getCurrentUser()
      fetchMock.mockResolvedValueOnce(new Response('nu', { status: 403 }))
      await expect(del('/admin/quizzes/1')).rejects.toBeInstanceOf(ApiError)
      fetchMock.mockResolvedValueOnce(json({ idleTimeoutMinutes: 60 }))
      await keepSessionAlive()

      expect(stored()).toBe(false)
    })
  })

  describe('network errors', () => {
    it('a request that never reaches the server rejects as it is (no ApiError, no refresh)', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

      await expect(getCurrentUser()).rejects.toThrow('Failed to fetch')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('a refresh lost on the network counts as a failed refresh: the 401 stands', async () => {
      fetchMock
        .mockResolvedValueOnce(new Response('', { status: 401 }))
        .mockRejectedValueOnce(new TypeError('Failed to fetch')) // POST /auth/refresh

      await expect(getCurrentUser()).rejects.toMatchObject({ status: 401 })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('a 401 on logout or on the activity ping is the real answer, never refreshed', async () => {
      fetchMock.mockResolvedValue(new Response('', { status: 401 }))

      await expect(logout()).rejects.toMatchObject({ status: 401 })
      await expect(keepSessionAlive()).rejects.toMatchObject({ status: 401 })
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/logout', '/api/auth/activity'])
    })

    it('a failed response whose body cannot be read still becomes an ApiError', async () => {
      const broken = new Response('x', { status: 500 })
      vi.spyOn(broken, 'text').mockRejectedValue(new Error('stream broke'))
      fetchMock.mockResolvedValueOnce(broken)

      await expect(del('/quizzes/1')).rejects.toMatchObject({ status: 500, body: '' })
    })
  })

  describe('refusal headers', () => {
    it('reads how many handed-in and open attempts blocked a delete', () => {
      const headers = new Headers({ 'X-Handed-In-Attempts': '4', 'X-Attempts-In-Progress': '2' })
      const refused = new ApiError(409, '', headers)

      expect(handedInAttempts(refused)).toBe(4)
      expect(attemptsInProgress(refused)).toBe(2)
    })

    it('is null for any other error', () => {
      expect(handedInAttempts(new ApiError(409, ''))).toBeNull()
      expect(attemptsInProgress(new ApiError(409, '', new Headers()))).toBeNull()
      expect(handedInAttempts(new Error('x'))).toBeNull()
    })
  })

  describe('sign-in', () => {
    it('a 202 means the authenticator code is still needed', async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))
      await expect(login('ana@scoala.ro', 'parola')).resolves.toBeNull()

      fetchMock.mockResolvedValueOnce(json({ email: 'ana@scoala.ro', role: 'STUDENT', status: 'ACTIVE' }))
      await expect(login('ana@scoala.ro', 'parola')).resolves.toMatchObject({ email: 'ana@scoala.ro' })
    })

    it('the second step sends the code', async () => {
      fetchMock.mockResolvedValueOnce(json({ email: 'ana@scoala.ro' }))

      await verifyTwoFactor('123456')

      expect(lastCall()[0]).toBe('/api/auth/2fa/verify')
      expect(JSON.parse(lastCall()[1].body as string)).toEqual({ code: '123456' })
    })
  })

  describe('two-step setup', () => {
    it('status, setup, enable, new recovery codes and disable call their own addresses', async () => {
      fetchMock
        .mockResolvedValueOnce(json({ enabled: false, required: true, recoveryCodesLeft: 0 }))
        .mockResolvedValueOnce(json({ secret: 'ABC', otpauthUri: 'otpauth://x' }))
        .mockResolvedValueOnce(json({ recoveryCodes: ['a', 'b'] }))
        .mockResolvedValueOnce(json({ recoveryCodes: ['c'] }))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))

      expect(await getTwoFactorStatus()).toMatchObject({ required: true })
      expect(await startTwoFactorSetup()).toMatchObject({ secret: 'ABC' })
      expect(await enableTwoFactor('111111')).toEqual(['a', 'b'])
      expect(await regenerateRecoveryCodes('222222')).toEqual(['c'])
      await disableTwoFactor('333333')

      expect(fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`)).toEqual([
        'GET /api/me/2fa',
        'POST /api/me/2fa/setup',
        'POST /api/me/2fa/enable',
        'POST /api/me/2fa/recovery-codes',
        'POST /api/me/2fa/disable',
      ])
    })
  })

  describe('account links', () => {
    it('encodes the token of an email link', async () => {
      fetchMock.mockResolvedValueOnce(json({ status: 'ACTIVE' })).mockResolvedValueOnce(json({ role: 'STUDENT' }))

      await verifyEmail('a+b/c=')
      expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/verify-email?token=a%2Bb%2Fc%3D')
      await previewInvite('x y')
      expect(fetchMock.mock.calls[1][0]).toBe('/api/public/invites/preview?token=x%20y')
    })

    it('register, forgot and reset password post their forms', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

      await register({ email: 'a@b.ro', fullName: 'A', password: 'p', inviteToken: 't' })
      await forgotPassword('a@b.ro')
      await resetPassword('tok', 'noua')

      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password',
      ])
      expect(JSON.parse(lastCall()[1].body as string)).toEqual({ token: 'tok', newPassword: 'noua' })
    })

    it('putJson sends JSON with a PUT and the activity ping returns the idle limit', async () => {
      fetchMock.mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({ idleTimeoutMinutes: 60 }))

      await putJson('/me/x', { a: 1 })
      expect(lastCall()[1]).toMatchObject({ method: 'PUT', body: '{"a":1}' })
      expect(new Headers(lastCall()[1].headers).get('Content-Type')).toBe('application/json')
      await expect(keepSessionAlive()).resolves.toEqual({ idleTimeoutMinutes: 60 })
    })
  })
})
