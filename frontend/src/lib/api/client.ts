import { markAllStale } from '@/lib/queryClient'

export type Role = 'ADMIN' | 'TEACHER' | 'STUDENT' | 'PARENT' | 'PRINCIPAL'

export type AccountStatus =
  | 'PENDING_VERIFICATION'
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'

export interface User {
  email: string
  fullName: string
  role: Role | null
  status: AccountStatus
  /** F8: two-step sign-in (authenticator app) is on for this account. */
  twoFactorEnabled?: boolean
  /** F8: an admin who must set it up before the staff pages open. */
  twoFactorSetupRequired?: boolean
  /** V88: the guided tour was finished or skipped (it starts once while false). */
  tourCompleted?: boolean
  /** V88: "Primii pași" was put away on Acasă. */
  checklistHidden?: boolean
  /** V127: a student whose account has no agreement yet (theirs from 16, else a parent's): only /acord opens. */
  consentNeeded?: boolean
}

export class ApiError extends Error {
  status: number
  body: string
  headers: Headers | null

  constructor(status: number, body: string, headers: Headers | null = null) {
    super(`API error: ${status}`)
    this.status = status
    this.body = body
    this.headers = headers
  }
}

/** On a refused delete of a test students handed in: how many attempts „Șterge și notele” would take; else null. */
export function handedInAttempts(error: unknown): number | null {
  const value = error instanceof ApiError ? error.headers?.get('X-Handed-In-Attempts') : null
  return value ? Number(value) : null
}

/** On a refused delete of a published test students are writing: how many attempts are open right now. */
export function attemptsInProgress(error: unknown): number | null {
  const value = error instanceof ApiError ? error.headers?.get('X-Attempts-In-Progress') : null
  return value ? Number(value) : null
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[1]) : null
}

export function send(path: string, options: RequestInit): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  // Double-submit CSRF: echo the XSRF-TOKEN cookie on state-changing requests. Read per attempt,
  // so a replay after a refresh echoes whatever token the cookie holds by then.
  if (method !== 'GET' && method !== 'HEAD') {
    const csrfToken = readCookie('XSRF-TOKEN')
    if (csrfToken) {
      headers.set('X-XSRF-TOKEN', csrfToken)
    }
  }
  return fetch(`/api${path}`, {
    credentials: 'include',
    ...options,
    headers,
  })
}

/** Endpoints where a 401 is the real answer, not a stale access token. */
const NO_REFRESH_ON_401 = ['/auth/refresh', '/auth/login', '/auth/logout', '/auth/activity']

let refreshInFlight: Promise<boolean> | null = null

/**
 * Trades the refresh cookie for a fresh access cookie. Concurrent callers share one in-flight
 * request: the backend rotates (and so invalidates) the refresh token on use, so parallel
 * rotations would race and log the user out.
 */
function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  let response = await send(path, options)

  // The access cookie lasts an hour, the refresh session days. Without this a tab left open past
  // that hour keeps rendering the data it already fetched while every new call 401s — the request
  // is rejected by the authorization filter before reaching a controller, so replaying is safe.
  if (response.status === 401 && !NO_REFRESH_ON_401.includes(path)) {
    if (await refreshSession()) {
      response = await send(path, options)
    }
  }

  if (!response.ok) {
    if (response.status === 403) window.dispatchEvent(new Event(REFUSED_EVENT))
    const body = await response.text().catch(() => '')
    throw new ApiError(response.status, body, response.headers)
  }
  // A save changes what other pages show: they ask the server again next time (lib/queryClient).
  if (WRITES.has((options.method ?? 'GET').toUpperCase()) && !NOT_A_CHANGE.includes(path)) markAllStale()
  return response
}

/** The server refused a call (403): what this person may open can have changed meanwhile (context/AuthContext). */
export const REFUSED_EVENT = 'mathlms:refused'

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
/** Writes that change no data a page shows: the keep-alive ping runs every few minutes. */
const NOT_A_CHANGE = ['/auth/activity', '/auth/refresh']

export async function postJson(path: string, payload: unknown): Promise<Response> {
  return apiFetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function putJson(path: string, payload: unknown): Promise<Response> {
  return apiFetch(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function del(path: string): Promise<void> {
  await apiFetch(path, { method: 'DELETE' })
}

export async function getCurrentUser(): Promise<User> {
  const response = await apiFetch('/auth/me')
  return response.json()
}

/** The signed-in user, or null when the password was right but the authenticator code is still needed (202). */
export async function login(email: string, password: string): Promise<User | null> {
  const response = await postJson('/auth/login', { email, password })
  return response.status === 202 ? null : response.json()
}

/** F8: the second step of a sign-in — a 6-digit code from the app, or a recovery code. */
export async function verifyTwoFactor(code: string): Promise<User> {
  const response = await postJson('/auth/2fa/verify', { code })
  return response.json()
}

export interface TwoFactorStatus {
  enabled: boolean
  required: boolean
  recoveryCodesLeft: number
}

export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  const response = await apiFetch('/me/2fa')
  return response.json()
}

/** A new secret for the authenticator app; nothing changes until `enableTwoFactor` proves the app has it. */
export async function startTwoFactorSetup(): Promise<{ secret: string; otpauthUri: string }> {
  const response = await postJson('/me/2fa/setup', {})
  return response.json()
}

/** Turns it on with the app's first code; the recovery codes, shown this once. */
export async function enableTwoFactor(code: string): Promise<string[]> {
  const response = await postJson('/me/2fa/enable', { code })
  return ((await response.json()) as { recoveryCodes: string[] }).recoveryCodes
}

export async function regenerateRecoveryCodes(code: string): Promise<string[]> {
  const response = await postJson('/me/2fa/recovery-codes', { code })
  return ((await response.json()) as { recoveryCodes: string[] }).recoveryCodes
}

export async function disableTwoFactor(code: string): Promise<void> {
  await postJson('/me/2fa/disable', { code })
}

export interface RegisterPayload {
  email: string
  fullName: string
  password: string
  inviteToken: string
}

export async function register(payload: RegisterPayload): Promise<void> {
  await postJson('/auth/register', payload)
}

export async function forgotPassword(email: string): Promise<void> {
  await postJson('/auth/forgot-password', { email })
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await postJson('/auth/reset-password', { token, newPassword })
}

/** What the account became: ACTIVE (it joined through a class/parent link — sign in now) or PENDING_APPROVAL. */
export interface VerifyEmailResult {
  status: AccountStatus
}

export async function verifyEmail(token: string): Promise<VerifyEmailResult> {
  const response = await apiFetch(`/auth/verify-email?token=${encodeURIComponent(token)}`)
  return response.json()
}

/** What a /register?token=… link is for, before the form is filled in. A dead link answers 410 with the reason. */
export interface InvitePreview {
  role: Role
  /** The class a class link enrols into; null for other links. */
  className: string | null
  /** true = a class/parent link: active as soon as the email is confirmed; false = the teacher approves it. */
  direct: boolean
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const response = await apiFetch(`/public/invites/preview?token=${encodeURIComponent(token)}`)
  return response.json()
}

export async function logout(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' })
}

/**
 * Tells the server the person is still working, so the session does not close after an idle hour. Runs on the
 * refresh cookie alone; 401 = the session is gone. The answer names the idle limit to warn and sign out by.
 */
export async function keepSessionAlive(): Promise<{ idleTimeoutMinutes: number }> {
  const response = await apiFetch('/auth/activity', { method: 'POST' })
  return response.json()
}
