import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, type AnswerFeedback, type Confidence } from '@/lib/api'
import { AnswerQueue, type PendingAnswer } from '@/lib/answerQueue'

/** saving: on its way · queued: waiting for the connection (it retries by itself). Nothing = on the server. */
export type SyncStatus = 'saving' | 'queued'

const MAX_DELAY_MS = 30_000

/**
 * Worth sending again later: no connection (fetch throws a TypeError), the server or the proxy is down or busy, the
 * rate limiter asks to slow down, or the session ended (401 after the refresh failed: the same answer goes through
 * once the student signs in again, and it stays on this device until then). Anything else is a real answer from the
 * server and retrying would not change it.
 */
export function isRetryable(e: unknown): boolean {
  if (e instanceof TypeError) return true
  return e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500)
}

/**
 * Sends a quiz's answers through an {@link AnswerQueue}: each choice is stored first, then sent; one request per
 * question at a time; failures that may pass are retried after 1 s, 2 s, 4 s… (at most 30 s, with jitter, so a
 * classroom whose Wi-Fi comes back does not reconnect in the same second), and at once when the browser says it is
 * online again. Refusals go to `onRejected`. The answer PUT is idempotent, so sending one twice is harmless.
 */
export function useAnswerSync({
  attemptId,
  send,
  onSaved,
  onRejected,
}: {
  attemptId: number | null
  send: (answer: PendingAnswer, clientId: string) => Promise<AnswerFeedback | null>
  /** The server has `answer` (and, in a practice, its verdict); not called when a newer choice is still waiting. */
  onSaved: (answer: PendingAnswer, feedback: AnswerFeedback | null) => void
  /**
   * The server refused `answer` for good (not a connection problem): it is dropped from the queue. `superseded`: a newer
   * answer to the same question is already waiting, so the refused one no longer matters.
   */
  onRejected: (answer: PendingAnswer, error: unknown, superseded: boolean) => void
}) {
  const queue = useRef<AnswerQueue | null>(null)
  const inFlight = useRef(new Set<number>())
  // Questions whose answer is kept on the device but not sent yet (a number still being typed).
  const deferred = useRef(new Set<number>())
  // Questions whose last answer the server refused: a hand-in must not hear "all sent" while one is missing.
  const rejected = useRef(new Set<number>())
  const [rejectedCount, setRejectedCount] = useState(0)
  const failures = useRef(0)
  const timer = useRef<number | null>(null)
  // flush() callers: told true when the queue is empty, false when a whole round of sending failed (no connection).
  const waiters = useRef(new Set<(empty: boolean) => void>())
  // What each question's answer is doing, rebuilt after every change to the queue.
  const [statuses, setStatuses] = useState<Map<number, SyncStatus>>(() => new Map())
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const callbacks = useRef({ send, onSaved, onRejected })
  useLayoutEffect(() => {
    callbacks.current = { send, onSaved, onRejected }
  })

  const [storageFailed, setStorageFailed] = useState(false)
  const changed = useCallback(() => {
    const next = new Map<number, SyncStatus>()
    for (const entry of queue.current?.pending() ?? []) {
      if (deferred.current.has(entry.itemId)) continue // still being typed: not "waiting for the connection"
      next.set(entry.itemId, inFlight.current.has(entry.itemId) ? 'saving' : 'queued')
    }
    setStatuses(next)
    setStorageFailed(queue.current?.storageFailed ?? false)
    setRejectedCount(rejected.current.size)
    if (queue.current && queue.current.pending().length === 0) {
      waiters.current.forEach((wake) => wake(rejected.current.size === 0))
      waiters.current.clear()
    }
  }, [])

  // pump() calls itself again from its own callbacks: through a ref, so the callback never reads itself mid-definition.
  const again = useRef<() => void>(() => undefined)
  const pump = useCallback(() => {
    const q = queue.current
    if (!q) return
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    for (const entry of q.pending()) {
      if (inFlight.current.has(entry.itemId) || deferred.current.has(entry.itemId)) continue
      inFlight.current.add(entry.itemId)
      callbacks.current.send(entry, q.clientId).then(
        (feedback) => {
          failures.current = 0
          inFlight.current.delete(entry.itemId)
          q.settle(entry)
          rejected.current.delete(entry.itemId)
          // A newer choice made meanwhile is still waiting: its feedback is the one that counts.
          if (!q.pendingFor(entry.itemId)) callbacks.current.onSaved(entry, feedback)
          changed()
          again.current()
        },
        (error: unknown) => {
          inFlight.current.delete(entry.itemId)
          if (isRetryable(error)) {
            failures.current++
            if (inFlight.current.size === 0) {
              // Nothing got through this round: a waiting hand-in hears it now instead of after its whole timeout.
              waiters.current.forEach((wake) => wake(false))
              waiters.current.clear()
            }
            if (timer.current === null) {
              const delay = Math.min(MAX_DELAY_MS, 1000 * 2 ** (failures.current - 1)) * (0.5 + Math.random() / 2)
              timer.current = window.setTimeout(() => {
                timer.current = null
                again.current()
              }, delay)
            }
          } else {
            q.settle(entry)
            const superseded = Boolean(q.pendingFor(entry.itemId))
            if (!superseded) rejected.current.add(entry.itemId)
            callbacks.current.onRejected(entry, error, superseded)
            changed()
            again.current() // sends the newer answer, if there is one
            return
          }
          changed()
        },
      )
    }
    changed()
  }, [changed])

  useLayoutEffect(() => {
    again.current = pump
  }, [pump])

  // The attempt's queue, with whatever a reload or a closed tab left in it: send it now.
  useEffect(() => {
    if (attemptId === null) return
    queue.current = new AnswerQueue(attemptId)
    rejected.current.clear()
    deferred.current.clear() // what a reload left on the device goes now
    pump()
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = null
    }
  }, [attemptId, pump])

  useEffect(() => {
    const up = () => {
      setOnline(true)
      failures.current = 0
      pump()
    }
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [pump])

  /**
   * Keeps the answer on the device and sends it. With `deferSend` it is only kept: a reload or a closed tab does not
   * lose it, and the next plain enqueue, a flush or the next page load sends it.
   */
  const enqueue = useCallback((itemId: number, answer: number | string | Record<number, string>, deferSend = false,
    confidence: Confidence | null = null) => {
    rejected.current.delete(itemId)
    if (deferSend) deferred.current.add(itemId)
    else deferred.current.delete(itemId)
    queue.current?.enqueue(itemId, answer, confidence)
    if (deferSend) changed()
    else pump()
  }, [changed, pump])

  /**
   * Sends everything now and waits for the queue to empty: true when it did and the server refused none of the last
   * answers, false when a round of sending failed (no connection), an answer was refused, or `timeoutMs` passed first.
   */
  const flush = useCallback((timeoutMs: number) => {
    const q = queue.current
    if (!q || q.pending().length === 0) return Promise.resolve(rejected.current.size === 0)
    failures.current = 0
    deferred.current.clear() // handing in: a number still in its pause goes too
    pump()
    return new Promise<boolean>((resolve) => {
      const wake = (empty: boolean) => {
        window.clearTimeout(limit)
        resolve(empty)
      }
      const limit = window.setTimeout(() => {
        waiters.current.delete(wake)
        resolve(q.pending().length === 0 && rejected.current.size === 0)
      }, timeoutMs)
      waiters.current.add(wake)
    })
  }, [pump])

  /** After hand-in: nothing of this attempt is kept or retried. */
  const clear = useCallback(() => {
    queue.current?.clear()
    rejected.current.clear()
    deferred.current.clear()
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    changed()
  }, [changed])

  return {
    enqueue,
    flush,
    clear,
    online,
    statusOf: (itemId: number): SyncStatus | undefined => statuses.get(itemId),
    pendingCount: statuses.size,
    /** Questions whose last answer the server refused (and none newer was given since). */
    rejectedCount,
    /** The answers could not be kept on this device: closing or reloading the page now would lose the unsent ones. */
    storageFailed,
    /** Some answers wait for a retry (not just on their way). */
    waiting: [...statuses.values()].some((s) => s === 'queued'),
  }
}
