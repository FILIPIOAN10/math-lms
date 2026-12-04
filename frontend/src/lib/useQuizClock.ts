import { useEffect, useRef, useState } from 'react'
import { elapsedClock, secondsLeft } from '@/lib/countdown'
import { toast } from '@/lib/toast'

export type TimerTone = 'normal' | 'warning' | 'danger'

/** Calm, then amber in the last ten minutes (as on the home page's clock), then red in the last one. */
export function timerTone(left: number): TimerTone {
  if (left <= 60) return 'danger'
  if (left <= 10 * 60) return 'warning'
  return 'normal'
}

export const TIMER_CLASSES: Record<TimerTone, string> = {
  normal: 'bg-background',
  // Opaque: the bar sits over the questions as they scroll under it. Mixed in OKLab: in OKLCH the hue would travel
  // from amber toward white's 0° and the bar would turn pink.
  warning: 'bg-[color-mix(in_oklab,var(--warning)_25%,var(--background))] text-foreground',
  danger: 'bg-destructive text-white dark:text-background',
}

/**
 * Said once to a screen reader when the clock crosses into a new tone (a polite live region is only read when its text
 * changes, so the per-second countdown itself is never read out).
 */
export const TIMER_ANNOUNCEMENTS: Record<TimerTone, string> = {
  normal: '',
  warning: 'Mai ai mai puțin de 10 minute.',
  danger: 'Mai ai mai puțin de un minut.',
}

/**
 * A timed test's countdown, ticking once a second. Only a display: the server holds the deadline. `receivedAt` is when
 * the attempt (with the server's clock) arrived, so a wrong device clock does not move the deadline. The warnings at
 * 10 minutes and 1 minute also show as a toast, once per step (silent for screen readers: the timer has its own live
 * region). `timeLeft` is null without a deadline.
 */
export function useQuizClock(deadlineAt: string | null, serverNow: string | null, receivedAt: number) {
  const [now, setNow] = useState(() => elapsedClock())
  useEffect(() => {
    if (!deadlineAt) return
    const timer = window.setInterval(() => setNow(elapsedClock()), 1000)
    return () => window.clearInterval(timer)
  }, [deadlineAt])

  // Never before the moment the attempt arrived: the first tick may still be due right after it.
  const timeLeft = deadlineAt && serverNow !== null
    ? secondsLeft(deadlineAt, serverNow, receivedAt, Math.max(now, receivedAt))
    : null
  const timeUp = timeLeft === 0

  const clockTone = timeLeft !== null && !timeUp ? timerTone(timeLeft) : null
  const lastClockTone = useRef<TimerTone | null>(null)
  useEffect(() => {
    if (clockTone === null) return
    if (clockTone !== 'normal' && clockTone !== lastClockTone.current) {
      toast({ message: TIMER_ANNOUNCEMENTS[clockTone], tone: clockTone === 'danger' ? 'danger' : 'warning', key: 'quiz-clock', announce: false })
    }
    lastClockTone.current = clockTone
  }, [clockTone])

  return { timeLeft, timeUp, tone: timeLeft !== null ? timerTone(timeLeft) : ('normal' as TimerTone) }
}
