import { TriangleAlert } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { Link } from 'react-router-dom'

/** What just happened, said in words; `warn` = it only partly worked (amber, no tick). */
export interface Notice { text: string; homework: boolean; warn?: boolean }

/** The confirmation after "Publică": what happened, and the way to the homework when one was given. */
export function PublishedNotice({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  return (
    <div role="status" className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
      notice.warn
        ? 'border-warning/40 bg-warning-soft text-warning-foreground'
        : 'border-success/40 bg-success-soft text-success-foreground'}`}>
      <span>{notice.warn ? <InlineIcon icon={TriangleAlert} /> : '✓ '}{notice.text}</span>
      <span className="flex items-center gap-3">
        {notice.homework && <Link to="/admin/assignments" className="font-medium underline-offset-4 hover:underline">Vezi tema</Link>}
        <button type="button" onClick={onClose} aria-label="Închide mesajul" className="text-lg leading-none">×</button>
      </span>
    </div>
  )
}
