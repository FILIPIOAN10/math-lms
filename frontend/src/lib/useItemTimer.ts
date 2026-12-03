import { useEffect, useRef } from 'react'
import { addAttemptTime } from '@/lib/api'
import { ItemTimer } from '@/lib/simulation'

const FLUSH_MS = 30_000

/**
 * 6.3: time per question in a simulation. Counts the question in view, stops while the page is hidden, and sends the
 * seconds every 30 s, when the page is hidden and when it is left; the returned function sends at once (call it before handing in). A lost send is only a lost statistic: no retry.
 * `attemptId` null = off.
 */
export function useItemTimer(attemptId: number | null, itemId: number | null): () => Promise<void> {
  const timer = useRef<ItemTimer | null>(null)
  const sendNow = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    if (attemptId === null) return
    const t = new ItemTimer()
    timer.current = t
    const send = async () => {
      const seconds = t.flush()
      if (Object.keys(seconds).length > 0) await addAttemptTime(attemptId, seconds).catch(() => {})
    }
    sendNow.current = send
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        t.pause()
        void send()
      } else {
        t.resume()
      }
    }
    const interval = window.setInterval(() => void send(), FLUSH_MS)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
      void send()
      timer.current = null
      sendNow.current = async () => {}
    }
  }, [attemptId])

  useEffect(() => {
    timer.current?.focus(itemId)
  }, [attemptId, itemId])

  // Before handing in: the server takes time only while the attempt is in progress.
  return () => sendNow.current()
}
