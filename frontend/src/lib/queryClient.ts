import { QueryClient, QueryClientContext, type QueryKey } from '@tanstack/react-query'
import { useContext } from 'react'
import { clearOffline } from '@/lib/offlineStore'

/**
 * The one cache of server data for this tab (TanStack Query). What a page loaded shows at once on the way back, then
 * refreshes once it is older than 30 s, when the tab gets focus again, or after a save (see markAllStale). Cleared on
 * sign-in and sign-out (clearCached below): the next account must never see this one's data.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: retryOnce, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
})

/**
 * One more try after a network or server failure (502, 500, no connection). A refusal (403: switched off or not
 * allowed, 404, 401) would only be refused again, so it shows at once and asks for nothing more.
 */
export function retryOnce(failures: number, error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status
  return failures < 1 && (status === undefined || status === 0 || status >= 500)
}

/**
 * The client of the nearest QueryClientProvider, else the app's own. The app always has the provider (main.tsx); a
 * test gives each render its own client (test/query.tsx), and a test that does not still starts clean, because the
 * shared one is cleared after every test (test/setup.ts).
 */
export function useAppQueryClient(): QueryClient {
  return useContext(QueryClientContext) ?? queryClient
}

/**
 * After a save anywhere: every stored answer counts as old, so the next page that shows it asks the server again
 * (while still showing the old one at once). Nothing is fetched now - the page that saved refreshes what it shows.
 */
export function markAllStale() {
  void queryClient.invalidateQueries({ refetchType: 'none' })
}

/** Bumped by clearCached: a load that started before it must not put the previous person's data back. */
let generation = 0

/** Call on sign-in and sign-out: the next account must never see this one's data, nor a load still on its way. */
export function clearCached() {
  void queryClient.cancelQueries()
  queryClient.clear()
  void clearOffline()
  generation++
}

/**
 * For a page that keeps its own list state (pages appended, rows changed in place, polled: Corectură, Mesaje): what is
 * stored under its domain key, or undefined. Pair it with writeStored after each fresh load.
 */
export function readStored<T>(key: QueryKey): T | undefined {
  return queryClient.getQueryData<T>(key)
}

/** Stores a fresh load under `key`, unless clearCached ran since it started (`since` = cacheGeneration() then). */
export function writeStored<T>(key: QueryKey, value: T, since: number) {
  if (since === generation) queryClient.setQueryData<T>(key, value)
}

/** Read before starting a load, and hand it to writeStored. */
export function cacheGeneration(): number {
  return generation
}
