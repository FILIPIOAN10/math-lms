import type { Confidence } from '@/lib/api'

/** The three taps, in the order shown (worded so they fit a girl and a boy alike). */
export const CONFIDENCE_CHOICES: { value: Confidence; label: string }[] = [
  { value: 'GUESS', label: 'Am ghicit' },
  { value: 'THINK', label: 'Cred că da' },
  { value: 'SURE', label: 'Știu sigur' },
]

/** Fewer "Știu sigur" answers than this say nothing yet: 1 right out of 1 is not "always right". */
export const CALIBRATION_MIN = 5

/** How many of the answers tapped "Știu sigur" were right, as the server counts them. */
export interface Calibration {
  sure: number
  sureCorrect: number
}

/** "Când ai zis „Știu sigur”, ai avut dreptate la 8 din 10." - or null while there are too few to say anything. */
export function calibrationLine(calibration: Calibration | null | undefined): string | null {
  if (!calibration || calibration.sure < CALIBRATION_MIN) return null
  return `Când ai zis „Știu sigur”, ai avut dreptate la ${calibration.sureCorrect} din ${calibration.sure}.`
}

/** What the statistics know of an option: whether it is right, and how sure those who chose it said they were (V117). */
export interface OptionConfidence {
  correct: boolean
  rated?: number
  sure?: number
  guessed?: number
}

/** "Most were sure" takes at least this many saying „Știu sigur”: one sure student is not a pattern. */
const MISCONCEPTION_MIN_SURE = 2

/**
 * The line under an option of the statistics, counted only among those who said how sure they were: on a wrong
 * option how many were sure (most of them: a misconception to clear up, not a guess); on the right one how many
 * guessed. Null when there is nothing to say.
 */
export function optionConfidenceLine(option: OptionConfidence): string | null {
  const rated = option.rated ?? 0
  if (rated === 0) return null
  if (option.correct) {
    const guessed = option.guessed ?? 0
    return guessed > 0 ? `${guessed} din ${rated} au zis „Am ghicit”.` : null
  }
  const sure = option.sure ?? 0
  if (sure === 0) return null
  return sure >= MISCONCEPTION_MIN_SURE && sure * 2 > rated
    ? `${sure} din ${rated} au zis „Știu sigur”: o confuzie de lămurit, nu o ghicire.`
    : `${sure} din ${rated} au zis „Știu sigur”.`
}

/** The warning on a grilă whose right answers were mostly guesses (the server decides when). */
export function guessedRightLine(guessedRight: { guessed: number; rated: number }): string {
  return `Procentul spune prea mult: ${guessedRight.guessed} din ${guessedRight.rated} elevi care au răspuns corect `
    + 'și au spus cât de siguri sunt au zis „Am ghicit”.'
}
