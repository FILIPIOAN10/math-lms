/**
 * After a deploy the server holds only the new build's files. A tab (or the installed app) opened before it still asks
 * for the old ones the first time it opens a page, or loads KaTeX, MathLive or pdf.js: 404, and Vite reports it as
 * `vite:preloadError`. The cure is the new build, so the page reloads - once. A file still missing right after a
 * reload is a real fault: then the error screen shows, with its own "Reîncarcă", instead of a reload loop.
 */

/** A second missing file this soon after a reload is not a deploy any more. */
export const RELOAD_GAP_MS = 30_000
const LAST_RELOAD_KEY = 'mathlms-stale-build-reload'

/** Set once the reload is asked for: the error screen then says a new version is loading (see ErrorBoundary). */
export const reloadState = { forNewBuild: false }

interface StaleChunkContext {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  now: number
  reload: () => void
}

/** Reloads for the new build unless this tab just did; true when it reloads (and the error is not thrown). */
export function onStaleChunk(event: Event, { storage, now, reload }: StaleChunkContext): boolean {
  try {
    if (now - Number(storage.getItem(LAST_RELOAD_KEY) ?? 0) < RELOAD_GAP_MS) return false
    storage.setItem(LAST_RELOAD_KEY, String(now))
  } catch {
    return false // no session storage: a loop could not be told apart, so the person decides (error screen)
  }
  reloadState.forNewBuild = true
  event.preventDefault()
  reload()
  return true
}

/** Call once at start-up. Returns the function that stops listening (tests). */
export function reloadOnStaleChunks(reload: () => void = () => window.location.reload()): () => void {
  const listener = (event: Event) => {
    onStaleChunk(event, { storage: window.sessionStorage, now: Date.now(), reload })
  }
  window.addEventListener('vite:preloadError', listener)
  return () => window.removeEventListener('vite:preloadError', listener)
}
