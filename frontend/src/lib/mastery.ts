export type MasteryLevel = 'high' | 'mid' | 'low' | 'none'

/** Mastered from 80%, in progress from 50%, to review below that; no scored answer = no level. */
export function masteryLevel(percent: number | null): MasteryLevel {
  if (percent === null) return 'none'
  if (percent >= 80) return 'high'
  if (percent >= 50) return 'mid'
  return 'low'
}

/** A word for every level, shown next to the colour - the colour is never the only signal. */
export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  high: 'Stăpânit',
  mid: 'În lucru',
  low: 'De recapitulat',
  none: 'Fără date',
}

/** Cell / chip background + text, tuned for both themes. */
export const MASTERY_TONES: Record<MasteryLevel, string> = {
  high: 'bg-success/20 text-foreground',
  mid: 'bg-warning/25 text-foreground',
  low: 'bg-destructive/20 text-foreground',
  none: 'bg-muted text-muted-foreground',
}

/** The filled part of a progress bar. */
export const MASTERY_BARS: Record<MasteryLevel, string> = {
  high: 'bg-success',
  mid: 'bg-warning',
  low: 'bg-destructive',
  none: 'bg-transparent',
}

/**
 * The chapters to go back to first, by name: a parent reads this, so no codes like "A3". The EN ones come from the app's
 * one "start here" list (the child's weak spots, already in order), then the class's chapters under 50%, weakest first.
 * A chapter of the class and an EN one can have the same name: it counts once.
 */
export function chaptersToRevise(
  chapters: { chapterTitle: string; percent: number | null }[],
  enStartHere: { title: string }[],
  limit = 3,
): string[] {
  const weakClass = chapters.filter((c) => masteryLevel(c.percent) === 'low')
    .sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0)).map((c) => c.chapterTitle)
  return [...new Set([...enStartHere.map((c) => c.title), ...weakClass])].slice(0, limit)
}

/** Below this many students with data, a "class average" is really one or two children: shown, but not coloured. */
export const MIN_STUDENTS_FOR_AVERAGE = 3

/** The mean of the percents that exist (rounded), and how many students it is from; null when nobody has data. */
export function classAverage(percents: (number | null | undefined)[]): { percent: number; students: number } | null {
  const known = percents.filter((p): p is number => p !== null && p !== undefined)
  if (known.length === 0) return null
  return { percent: Math.round(known.reduce((a, b) => a + b, 0) / known.length), students: known.length }
}

/**
 * Who reads a mastery view. The teacher (and a parent) sees "De recapitulat" in red: it asks for action on someone
 * else's work. The student reads about their own work, where red under every chapter they have not got yet only
 * discourages: the same level is the brand's indigo, "start here", and the words are the same in both.
 */
export type MasteryAudience = 'staff' | 'student'

const STUDENT_TONES: Record<MasteryLevel, string> = { ...MASTERY_TONES, low: 'bg-primary/10 text-primary' }
const STUDENT_BARS: Record<MasteryLevel, string> = { ...MASTERY_BARS, low: 'bg-primary/70' }

export function masteryTones(audience: MasteryAudience): Record<MasteryLevel, string> {
  return audience === 'student' ? STUDENT_TONES : MASTERY_TONES
}

export function masteryBars(audience: MasteryAudience): Record<MasteryLevel, string> {
  return audience === 'student' ? STUDENT_BARS : MASTERY_BARS
}

/** How many chapters sit at each level - the summary over a student's own map. Chapters with no data are left out. */
export function masteryCounts(percents: (number | null)[]): Record<Exclude<MasteryLevel, 'none'>, number> & { total: number } {
  const counts = { high: 0, mid: 0, low: 0, total: 0 }
  for (const p of percents) {
    const level = masteryLevel(p)
    if (level === 'none') continue
    counts[level] += 1
    counts.total += 1
  }
  return counts
}
