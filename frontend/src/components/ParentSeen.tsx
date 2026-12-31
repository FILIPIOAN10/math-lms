import { useState } from 'react'
import type { QueryKey } from '@tanstack/react-query'
import { CheckCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { useRefresh } from '@/lib/queries'

/** „Am văzut”: the parent confirms a final grade or a sent report, once; then it says since when. The teacher sees it. */
export function ParentSeen({ seenAt, confirm, refreshes }: {
  seenAt: string | null | undefined
  confirm: () => Promise<void>
  /** The page's own query, read again after the confirmation. */
  refreshes: QueryKey
}) {
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function press() {
    setBusy(true)
    setError(null)
    try {
      await confirm()
      await refresh(refreshes)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (seenAt) {
    return (
      <p data-testid="parent-seen" className="flex items-center gap-2 text-sm text-muted-foreground print:hidden">
        <CheckCheck aria-hidden="true" className="size-4" />
        Ai confirmat că ai văzut, {formatDate(seenAt)}
      </p>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm print:hidden">
      <Button disabled={busy} onClick={() => void press()}>Am văzut</Button>
      <span className="text-muted-foreground">Profesorul află că ai văzut.</span>
      {error && <p role="alert" className="w-full text-destructive">{error}</p>}
    </div>
  )
}
