import { CloudOff } from 'lucide-react'
import { formatDate } from '@/lib/format'

/** Above a page read without internet: from when it is, and what does not work meanwhile. */
export function OfflineStrip({ since, children }: { since: string | null; children?: string }) {
  if (since === null) return null
  return (
    <div role="status" data-testid="offline-strip"
      className="flex items-start gap-2 rounded-lg border border-warning/60 bg-warning-soft px-3 py-2 text-sm">
      <CloudOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>Ești offline, vezi varianta din {formatDate(since)}.{children && ` ${children}`}</p>
    </div>
  )
}
