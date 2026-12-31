import type { FlagReason } from '@/lib/api'

/** „Întrebarea asta e greșită”: what a student can say is wrong, in the words both they and the teacher read. */
export const FLAG_REASONS: { reason: FlagReason; label: string }[] = [
  { reason: 'WRONG_KEY', label: 'Răspunsul marcat corect e greșit' },
  { reason: 'UNCLEAR', label: 'Enunțul nu e clar' },
  { reason: 'TYPO', label: 'E o greșeală de scriere' },
  { reason: 'FIGURE', label: 'Figura lipsește sau e greșită' },
]

export const flagReasonLabel = (reason: FlagReason) =>
  FLAG_REASONS.find((r) => r.reason === reason)?.label ?? reason
