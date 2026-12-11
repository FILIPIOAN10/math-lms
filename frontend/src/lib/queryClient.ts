import { QueryClient, QueryClientContext } from '@tanstack/react-query'
import { useContext } from 'react'

/**
 * The one cache of server data for this tab (TanStack Query). What a page loaded shows at once on the way back, then
 * refreshes once it is older than 30 s, when the tab gets focus again, or after a save (see markAllStale). Cleared on
 * sign-in and sign-out (lib/useCached clearCached): the next account must never see this one's data.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
})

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
