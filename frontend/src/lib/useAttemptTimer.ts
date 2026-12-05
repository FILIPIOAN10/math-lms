import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, type StartedAttemptDto } from '@/lib/api'
import { elapsedClock, secondsLeft } from '@/lib/countdown'
import { useQuizClock } from '@/lib/useQuizClock'

/**
 * The clock of a timed test being taken. Only a display: the SERVER holds the deadline. `markReceived` when the
 * attempt arrives (the countdown runs from the server's time then); `onTimeUp` runs once the countdown reaches zero.
 */
export function useAttemptTimer(attempt: StartedAttemptDto | null, onTimeUp: () => void) {
  const [receivedAt, setReceivedAt] = useState(0)
  const clock = useQuizClock(attempt?.deadlineAt ?? null, attempt?.serverNow ?? null, receivedAt)
  const { timeLeft, timeUp, tone } = clock

  const latestOnTimeUp = useRef(onTimeUp)
  useLayoutEffect(() => {
    latestOnTimeUp.current = onTimeUp
  })
  useEffect(() => {
    if (timeUp) latestOnTimeUp.current()
  }, [timeUp])

  /**
   * A 409 on an answer means "time is up" only for a timed attempt whose countdown has run out. Any other conflict
   * (e.g. the same answer saved twice at once from two tabs) is shown on the item and the student keeps working.
   */
  function isTimeUpConflict(e: unknown): boolean {
    return e instanceof ApiError && e.status === 409 && attempt?.deadlineAt != null
      && secondsLeft(attempt.deadlineAt, attempt.serverNow, receivedAt, elapsedClock()) === 0
  }

  return { timeLeft, timeUp, tone, isTimeUpConflict, markReceived: () => setReceivedAt(elapsedClock()) }
}
