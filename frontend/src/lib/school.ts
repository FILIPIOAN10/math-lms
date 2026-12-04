/** 7.5: small helpers of the school pages. */

import type { ClassPermission } from '@/lib/api'

/** 72.5 → "72,5%"; no number → "—". */
export function formatPercent(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${value.toLocaleString('ro-RO', { maximumFractionDigits: 1 })}%`
}

export const PERMISSION_LABELS: Record<ClassPermission, string> = {
  FULL: 'drepturi complete',
  GRADE: 'doar corectare',
}
