import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { isNoAnswer } from '@/lib/errors'
import { loadCopy, saveCopy } from '@/lib/offlineStore'
import { cacheGeneration } from '@/lib/queryClient'

/** While a kept copy is on screen, how often the server is asked again. */
export const RETRY_MS = 15_000

/** The queries showing a kept copy now → when the server gave it. */
const shown = new Map<string, string>()
const listeners = new Set<() => void>()

function note(key: string, savedAt: string | null) {
  if ((shown.get(key) ?? null) === savedAt) return
  if (savedAt === null) shown.delete(key)
  else shown.set(key, savedAt)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Query options for a page that can be read without internet (lib/offlineStore): each answer is kept, and when a request
 * gets no answer at all the kept one is given back. A refusal or a server error stays what it is.
 */
export function keptOffline<T>(queryKey: QueryKey, load: () => Promise<T>) {
  const key = JSON.stringify(queryKey)
  return {
    queryKey,
    // Asked even when the browser knows it is offline: otherwise the query waits and the copy is never read.
    networkMode: 'always' as const,
    queryFn: async ({ client }: { client: QueryClient }): Promise<T> => {
      const since = cacheGeneration()
      try {
        const fresh = await load()
        // Signed out meanwhile: it belongs to nobody any more.
        if (since === cacheGeneration()) void saveCopy(key, fresh)
        note(key, null)
        return fresh
      } catch (error) {
        const copy = isNoAnswer(error) ? await loadCopy<T>(key) : null
        note(key, copy?.savedAt ?? null)
        if (!copy) throw error
        // What this tab holds may be a step ahead of the copy (a note just saved).
        return client.getQueryData<T>(queryKey) ?? copy.data
      }
    },
  }
}

/** When the kept copy this query shows was made, or null while it shows the server's own answer. */
export function useKeptSince(queryKey: QueryKey): string | null {
  const key = JSON.stringify(queryKey)
  return useSyncExternalStore(subscribe, () => shown.get(key) ?? null)
}

/** The same, for the page itself: while it shows a copy, it asks again when the internet is back and every few seconds. */
export function useOfflineCopy(queryKey: QueryKey, refetch: () => unknown): string | null {
  const since = useKeptSince(queryKey)
  const offline = since !== null
  useEffect(() => {
    if (!offline) return
    const again = () => void refetch()
    const timer = window.setInterval(again, RETRY_MS)
    window.addEventListener('online', again)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', again)
    }
  }, [offline, refetch])
  return since
}
