import { ApiError } from '@/lib/api/client'
import { sendClientError, type ClientErrorKind } from '@/lib/api/clientErrors'
import { reloadState } from '@/lib/staleBuild'

/**
 * Errors in people's browsers, sent to the server, which counts them and raises an alert. Without this a page that
 * breaks on a student's phone in the middle of a test is known to nobody. Sent: the page's address without its query,
 * the error's text and stack. Not sent: who it was (the server notes only the role).
 */

/** One broken page can throw at every key press: a few reports say all there is to say. */
export const MAX_REPORTS = 5

const sent = new Set<string>()

/** Not faults of the app: no connection, a request given up, a browser's own notice, somebody's browser extension. */
const NOISE = /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?|Script error\.?|ResizeObserver loop.*)$/
const EXTENSION = /(chrome|moz|safari-web|safari)-extension:\/\//

function isNoise(error: unknown, message: string, stack: string): boolean {
  // An answer of the server: its own metrics count it, and the page has told the person
  if (error instanceof ApiError) return true
  // By name: a DOMException is not an Error everywhere
  if ((error as { name?: string } | null)?.name === 'AbortError') return true
  return NOISE.test(message) || EXTENSION.test(stack)
}

export function reportClientError(kind: ClientErrorKind, error: unknown, source = ''): void {
  // The previous version's file is gone after a deploy: the page is already loading the new one
  if (reloadState.forNewBuild) return
  const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 500) || 'unknown'
  const stack = ((error instanceof Error && error.stack) || source).slice(0, 4000)
  // A page that fell is always told, whatever brought it down
  if (kind !== 'RENDER' && isNoise(error, error instanceof Error ? error.message : message, stack)) return

  const page = window.location.pathname.slice(0, 300)
  const key = `${kind} ${page} ${message}`
  if (sent.has(key) || sent.size >= MAX_REPORTS) return
  sent.add(key)
  // A report that does not leave (no connection) is lost: never a second error because of the first
  sendClientError({ kind, page, message, stack }).catch(() => undefined)
}

/** Call once at start-up. Returns the function that stops listening (tests). */
export function reportUncaughtErrors(): () => void {
  const onError = (event: ErrorEvent) =>
    reportClientError('ERROR', event.error ?? event.message, `${event.filename}:${event.lineno}:${event.colno}`)
  const onRejection = (event: PromiseRejectionEvent) => reportClientError('REJECTION', event.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

/** Tests: a page freshly loaded. */
export function forgetReports(): void {
  sent.clear()
}
