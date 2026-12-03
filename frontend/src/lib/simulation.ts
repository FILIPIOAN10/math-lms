/** 6.3 Simulare EN: the words, the numbers and the per-question timer, kept apart from the screens. */

export const SIMULATION_MINUTES = 120

/** Recommended minutes per section; the ten left over are for reading the paper again. */
export const RECOMMENDED_MINUTES: Record<string, number> = {
  'SUBIECTUL I': 20,
  'SUBIECTUL al II-lea': 35,
  'SUBIECTUL al III-lea': 55,
}

/** "7,20". */
export function formatGrade(grade: number | null | undefined): string {
  if (grade === null || grade === undefined) return '—'
  return grade.toFixed(2).replace('.', ',')
}

/** "38 min, recomandat ~20". */
export function minutesLine(seconds: number, recommended: number): string {
  const minutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0
  return recommended > 0 ? `${minutes} min, recomandat ~${recommended}` : `${minutes} min`
}

const WARNINGS = [60, 15, 5]

/** The warning (minutes left) crossed between two readings of the clock, if any. */
export function warningAt(secondsBefore: number, secondsNow: number): number | null {
  for (const minutes of WARNINGS) {
    const mark = minutes * 60
    if (secondsBefore > mark && secondsNow <= mark) return minutes
  }
  return null
}

/**
 * The seconds spent on each question: the one in view counts, nothing counts while paused (page hidden). `flush`
 * hands over what accumulated since the last flush (the server adds deltas and caps them at the real time).
 */
export class ItemTimer {
  private current: number | null = null
  private since: number | null = null
  private pending = new Map<number, number>()
  private readonly now: () => number

  constructor(now: () => number = () => Date.now()) {
    this.now = now
  }

  private settle() {
    if (this.current !== null && this.since !== null) {
      const ms = this.now() - this.since
      this.pending.set(this.current, (this.pending.get(this.current) ?? 0) + ms)
      this.since = this.now()
    }
  }

  focus(itemId: number | null) {
    this.settle()
    this.current = itemId
    this.since = itemId === null ? null : this.now()
  }

  pause() {
    this.settle()
    this.since = null
  }

  resume() {
    if (this.current !== null) this.since = this.now()
  }

  /** Whole seconds per question since the last flush; the leftover milliseconds stay for the next one. */
  flush(): Record<number, number> {
    this.settle()
    const out: Record<number, number> = {}
    for (const [itemId, ms] of this.pending) {
      const seconds = Math.floor(ms / 1000)
      if (seconds > 0) out[itemId] = seconds
      this.pending.set(itemId, ms - seconds * 1000)
    }
    return out
  }
}

/** Where a past simulation opens: carry on, grade yourself, or read the report. */
export function simulationLink(
  s: { attemptId: number; quizId: number; status: string },
  grading: 'SELF' | 'TEACHER' = 'TEACHER',
): { to: string; label: string } {
  if (s.status === 'IN_PROGRESS') return { to: `/quizzes/${s.quizId}/take?simulare=1`, label: 'Continuă' }
  if (s.status === 'SUBMITTED' && grading === 'SELF') return { to: `/simulare/${s.attemptId}/autoevaluare`, label: 'Corectează-te' }
  return { to: `/simulare/${s.attemptId}/raport`, label: 'Raportul' }
}
