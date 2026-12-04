import { useEffect, useRef, useState } from 'react'
import { reportFocusLost } from '@/lib/api'

/**
 * 3.4 Focus mode, while a graded test runs (`attemptId` not null): closing or reloading the tab asks first (the answers
 * are saved, but the clock keeps running), and leaving it for another tab or app is counted - shown to the student as a
 * plain fact, and to the teacher only where they asked for it (an EN mock; the server ignores it otherwise). Never a
 * penalty. Returns how many times the student left during this visit.
 */
export function useFocusMode(attemptId: number | null): number {
  const [timesLeft, setTimesLeft] = useState(0)
  const runningAttempt = useRef<number | null>(null)
  runningAttempt.current = attemptId
  const running = attemptId !== null
  useEffect(() => {
    if (!running) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need it set to show their own "Leave site?" question
    }
    const onVisibility = () => {
      const id = runningAttempt.current
      if (document.visibilityState !== 'hidden' || id === null) return
      setTimesLeft((n) => n + 1)
      reportFocusLost(id).catch(() => undefined) // a lost count is no reason to bother the student
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [running])
  return timesLeft
}
