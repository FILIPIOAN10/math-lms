import { useCallback, useEffect, useRef, useState } from 'react'
import type { SaveStatus } from '@/lib/useAutosave'

/**
 * The forms of an open paper that save by themselves: how each stands, and how to send what it still holds. The browser
 * asks before the tab closes on something not yet on the server.
 */
export function usePendingSaves() {
  const flushes = useRef(new Map<string, () => Promise<boolean>>())
  const [statuses, setStatuses] = useState<Record<string, SaveStatus>>({})
  const registerFlush = useCallback((key: string, flush: (() => Promise<boolean>) | null) => {
    if (flush) flushes.current.set(key, flush)
    else flushes.current.delete(key)
  }, [])
  const reportStatus = useCallback((key: string, status: SaveStatus) => {
    setStatuses((all) => (all[key] === status ? all : { ...all, [key]: status }))
  }, [])
  const unsaved = Object.values(statuses).some((st) => st === 'dirty' || st === 'saving' || st === 'error' || st === 'incomplete')

  // Closing the tab with something not yet on the server: the browser asks first.
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  /** Sends everything still pending; false if something could not be saved. */
  async function flushAll(): Promise<boolean> {
    const results = await Promise.all([...flushes.current.values()].map((f) => f()))
    return results.every(Boolean)
  }

  /** Another paper opens: the forms of the one before are gone. */
  const forget = () => setStatuses({})

  return { registerFlush, reportStatus, flushAll, forget }
}
