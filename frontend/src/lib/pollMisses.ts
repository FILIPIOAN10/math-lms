import { ApiError } from '@/lib/api'

/** Failed checks in a row a poll lives through before it gives up (the work goes on on the server meanwhile). */
export const POLL_MISSES = 5

/**
 * Whether a poll should look again after this failure: a lost connection or a server hiccup (5xx) is waited out a few
 * times, because giving up makes the teacher start - and pay for - a second read. A refusal (4xx) ends it at once.
 */
export function pollAgain(error: unknown, missesInARow: number): boolean {
  const transient = !(error instanceof ApiError) || error.status >= 500
  return transient && missesInARow < POLL_MISSES
}
