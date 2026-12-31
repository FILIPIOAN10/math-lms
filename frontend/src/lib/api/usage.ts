import { apiFetch, send, type Role } from './client'

export type UsageEventName =
  | 'PAGE_VIEW'
  | 'TEST_STARTED'
  | 'TEST_SUBMITTED'
  | 'TEST_LEFT'
  | 'PHOTO_REJECTED'
  | 'TOUR_SKIPPED'
  | 'TUTOR_OPENED'
  | 'LESSON_CHECK'

export interface UsageEvent {
  name: UsageEventName
  page: string
}

/**
 * Tells the server what to count (never who: it takes only the role, from the session). Through `send`, not `apiFetch`,
 * for the same reasons as an error report (clientErrors.ts): it must not sign anyone in again, nor make pages reload.
 */
export async function sendUsage(events: UsageEvent[]): Promise<void> {
  await send('/usage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
    keepalive: true,
  })
}

export interface PageUsage {
  /** The address with `:id` for every id. */
  page: string
  /** NONE = an account not approved yet. */
  role: Role | 'NONE'
  count: number
}

export interface UsageSummary {
  days: number
  /** The most opened first. */
  pages: PageUsage[]
  testsStarted: number
  testsSubmitted: number
  testsLeft: number
  photosRejected: number
  toursSkipped: number
  tutorOpened: number
  lessonChecks: number
}

/** The last `days` days, today included (admin only). */
export async function getUsage(days: number): Promise<UsageSummary> {
  const response = await apiFetch(`/admin/usage?days=${days}`)
  return response.json()
}
