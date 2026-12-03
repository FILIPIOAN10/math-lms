import type { BankDifficulty, QuizItemType } from '@/lib/api'

export const DIFFICULTY_LABELS: Record<BankDifficulty, string> = {
  NEW: 'nouă',
  EASY: 'ușoară',
  MEDIUM: 'medie',
  HARD: 'grea',
}

export const TYPE_LABELS: Record<QuizItemType, string> = {
  SINGLE_CHOICE: 'Grilă',
  OPEN: 'Deschisă',
  NUMERIC: 'Răspuns numeric',
}

/** "60% din 12 răspunsuri" / "niciun răspuns încă". */
export function successLine(percent: number | null, answers: number): string {
  if (answers === 0 || percent === null) return 'niciun răspuns încă'
  return `${percent}% din ${answers === 1 ? '1 răspuns' : `${answers}${answers >= 20 ? ' de' : ''} răspunsuri`}`
}
