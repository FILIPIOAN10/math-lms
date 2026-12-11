import { useQuery, type QueryKey } from '@tanstack/react-query'
import { useCallback } from 'react'
import { queryClient, useAppQueryClient } from '@/lib/queryClient'

/** Bumped by clearCached: a load that started before it must not put the previous person's data back. */
let generation = 0

/** Where useCached keeps a page's string key in the query cache. New code uses lib/queryKeys and lib/queries. */
export const cachedKey = (key: string | null): QueryKey => ['cached', key]

/**
 * Shows what was loaded last time at once, then refreshes it when it is old (lib/queryClient) - so going back to a
 * page does not show the skeleton again. The key holds everything the result depends on (`quizzes:${classId}`);
 * null = load nothing. `data` is null only before the first load for that key: show the skeleton then. After a save,
 * call `reload()`. `stale`: a refresh failed but the last data is still shown - put a StaleNote under the title so
 * nobody takes it as current. `update(fn)` changes the data on screen AND the stored copy (a change made here, before
 * the server answers). Not for a test in progress or its answers: those must always come from the server.
 * Built on TanStack Query; a page moved to lib/queries uses useQuery directly instead.
 */
export function useCached<T>(key: string | null, load: () => Promise<T>) {
  const client = useAppQueryClient()
  const queryKey = cachedKey(key)
  const query = useQuery({ queryKey, queryFn: () => load(), enabled: key !== null }, client)
  const { refetch } = query

  const reload = useCallback(async () => {
    if (key !== null) await refetch()
  }, [key, refetch])

  const update = useCallback(
    (fn: (current: T) => T) => {
      if (key === null) return
      client.setQueryData<T>(cachedKey(key), (current) => (current === undefined ? current : fn(current)))
    },
    [client, key],
  )

  const data = query.data === undefined ? null : query.data
  const error: unknown = query.error
  return { data, error, reload, update, stale: error !== null && data !== null }
}

/**
 * For a page that keeps its own list state (pages appended, rows changed in place): what was stored under `key`, or
 * undefined. Pair it with writeCached after each fresh load.
 */
export function readCached<T>(key: string): T | undefined {
  return queryClient.getQueryData<T>(cachedKey(key))
}

/** Stores a fresh load under `key`, unless clearCached ran since it started (`since` = cacheGeneration() then). */
export function writeCached<T>(key: string, value: T, since: number) {
  if (since === generation) queryClient.setQueryData<T>(cachedKey(key), value)
}

/** Read before starting a load, and hand it to writeCached. */
export function cacheGeneration(): number {
  return generation
}

/** Call on sign-in and sign-out: the next account must never see this one's data. */
export function clearCached() {
  void queryClient.cancelQueries()
  queryClient.clear()
  generation++
}
