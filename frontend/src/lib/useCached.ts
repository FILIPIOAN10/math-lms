import { useCallback, useEffect, useRef, useState } from 'react'

/** What each page loaded last, by key, for this tab and this signed-in person only (cleared on sign-in and sign-out). */
const store = new Map<string, unknown>()
/** Bumped by clearCached: a load that started before it must not put the previous person's data back. */
let generation = 0

/**
 * Shows what was loaded last time at once, then refreshes it in the background - so going back to a page does not
 * show the skeleton again. The key holds everything the result depends on (`quizzes:${classId}`); null = load nothing.
 * `data` is null only before the first load for that key: show the skeleton then. After a save, call `reload()`.
 * `stale`: a refresh failed but the last data is still shown - put a StaleNote under the title so nobody takes it as
 * current. `update(fn)` changes the data on screen AND the stored copy (a change made here, before the server answers).
 * Not for a test in progress or its answers: those must always come from the server.
 */
export function useCached<T>(key: string | null, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(() => cachedValue<T>(key))
  const [error, setError] = useState<unknown>(null)
  const loadRef = useRef(load)
  loadRef.current = load
  const current = useRef(key)
  current.current = key

  const reload = useCallback(async () => {
    if (!key) return
    const started = generation
    try {
      const fresh = await loadRef.current()
      if (started !== generation) return
      store.set(key, fresh)
      if (current.current === key) {
        setData(fresh)
        setError(null)
      }
    } catch (e) {
      if (started === generation && current.current === key) setError(e)
    }
  }, [key])

  useEffect(() => {
    setData(cachedValue<T>(key))
    setError(null)
    void reload()
  }, [key, reload])

  const update = useCallback(
    (fn: (current: T) => T) => {
      if (!key || !store.has(key)) return
      const next = fn(store.get(key) as T)
      store.set(key, next)
      if (current.current === key) setData(next)
    },
    [key],
  )

  return { data, error, reload, update, stale: error !== null && data !== null }
}

function cachedValue<T>(key: string | null): T | null {
  return key !== null && store.has(key) ? (store.get(key) as T) : null
}

/**
 * For a page that keeps its own list state (pages appended, rows changed in place): what was stored under `key`, or
 * undefined. Pair it with writeCached after each fresh load.
 */
export function readCached<T>(key: string): T | undefined {
  return store.has(key) ? (store.get(key) as T) : undefined
}

/** Stores a fresh load under `key`, unless clearCached ran since it started (`since` = cacheGeneration() then). */
export function writeCached<T>(key: string, value: T, since: number) {
  if (since === generation) store.set(key, value)
}

/** Read before starting a load, and hand it to writeCached. */
export function cacheGeneration(): number {
  return generation
}

/** Call on sign-in and sign-out: the next account must never see this one's data. */
export function clearCached() {
  store.clear()
  generation++
}
