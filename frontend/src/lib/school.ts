/** 7.5: small helpers of the school pages. */

import type { ClassPermission, ClassSummary } from '@/lib/api'

/** 72.5 → "72,5%"; no number → "—". */
export function formatPercent(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

/** Why a principal finds "prea puține lucrări" in place of an average; the number is PrincipalService.MIN_STUDENTS. */
export const AVERAGE_NOTE = 'Un test intră în medii de la 5 elevi cu lucrări notate, ca să nu se vadă nota unuia singur.'

export const PERMISSION_LABELS: Record<ClassPermission, string> = {
  FULL: 'drepturi complete',
  GRADE: 'doar corectare',
}

/** May this teacher archive the class? Yes while the numbers are not here: the server has the last word. */
export function managesClass(summary: ClassSummary | null | undefined): boolean {
  return summary?.managed !== false
}
