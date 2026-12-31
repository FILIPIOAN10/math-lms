import { apiFetch, postJson } from './client'

// --- „Calcul rapid”: the student's record per level, for them alone ---

export type MentalMathLevel = 'ADDITION' | 'MULTIPLICATION' | 'FRACTIONS' | 'PERCENTS' | 'POWERS'

export interface MentalMathRecord {
  level: MentalMathLevel
  /** Right answers in one minute. */
  best: number
  playedOn: string
}

export async function getMentalMath(): Promise<MentalMathRecord[]> {
  const response = await apiFetch('/student/mental-math')
  return response.json()
}

/** One minute played; the record stays unless this is better. Answers with every record. */
export async function sendMentalMath(level: MentalMathLevel, correct: number): Promise<MentalMathRecord[]> {
  const response = await postJson('/student/mental-math', { level, correct })
  return response.json()
}
