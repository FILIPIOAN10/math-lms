import { sendUsage, type UsageEvent, type UsageEventName } from '@/lib/api/usage'

/**
 * Counting how the app is used: which pages are opened, how many tests are started and handed in. Only numbers per day
 * and role reach the database, never who. Events gather here and leave together; what fails to leave is dropped, since
 * a count is not worth a second request.
 */

export const FLUSH_MS = 10_000
/** What one request may carry (UsageDtos.MAX_EVENTS on the server). */
export const MAX_EVENTS = 20

let waiting: UsageEvent[] = []
let timer: number | undefined

/** `page`: where it happened, when the address has already moved on. */
export function track(name: UsageEventName, page: string = window.location.pathname): void {
  waiting.push({ name, page: page.slice(0, 300) })
  if (waiting.length >= MAX_EVENTS) flush()
  else timer ??= window.setTimeout(flush, FLUSH_MS)
}

export function flush(): void {
  window.clearTimeout(timer)
  timer = undefined
  if (waiting.length === 0) return
  const events = waiting
  waiting = []
  sendUsage(events).catch(() => undefined)
}

/** Call once at start-up: a page put away may never come back, so what waits leaves then. Returns how to stop (tests). */
export function flushWhenHidden(): () => void {
  const onChange = () => {
    if (document.visibilityState === 'hidden') flush()
  }
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

/** Tests: nothing waiting. */
export function forgetUsage(): void {
  window.clearTimeout(timer)
  timer = undefined
  waiting = []
}
