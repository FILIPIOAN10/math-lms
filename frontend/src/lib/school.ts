/** 7.5: small helpers of the school pages. */

import type { ClassPermission, ClassSummary } from '@/lib/api'

/** 72.5 → "72,5%"; no number → "—". */
export function formatPercent(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

export const PERMISSION_LABELS: Record<ClassPermission, string> = {
  FULL: 'drepturi complete',
  GRADE: 'doar corectare',
}

/** May this teacher archive the class? Yes while the numbers are not here: the server has the last word. */
export function managesClass(summary: ClassSummary | null | undefined): boolean {
  return summary?.managed !== false
}
