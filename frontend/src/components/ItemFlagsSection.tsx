import { useState } from 'react'
import { Link } from 'react-router-dom'
import { HomeSection } from '@/components/home/HomeBits'
import { LoadFailed } from '@/components/LoadFailed'
import { MathContent } from '@/components/MathContent'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { dismissItemFlags } from '@/lib/api'
import { errorKind, errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { flagReasonLabel } from '@/lib/itemFlags'
import { useItemFlags, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'

/**
 * The questions students say are wrong, the one named by most first: what they say, and the two places where it is put
 * right. „Am verificat” closes a question's flags, whatever the teacher decided. Nothing at all when none waits.
 */
export function ItemFlagsSection() {
  const query = useItemFlags()
  const refresh = useRefresh()
  const [closing, setClosing] = useState<number | null>(null)
  const kind = query.isError ? errorKind(query.error) : null
  const failed = !query.isFetching && (kind === 'server' || kind === 'offline')
  const rows = query.isError ? [] : (query.data ?? [])

  async function close(itemId: number) {
    setClosing(itemId)
    try {
      await dismissItemFlags(itemId)
      await refresh(queryKeys.quizzes.itemFlags())
    } catch (e) {
      toast({ tone: 'danger', message: errorMessage(e) })
    } finally {
      setClosing(null)
    }
  }

  if (failed) return <LoadFailed message="Întrebările semnalate de elevi nu s-au încărcat." onRetry={() => void query.refetch()} />
  if (rows.length === 0) return null
  return (
    <HomeSection title="Întrebări semnalate de elevi">
      <Card>
        <CardContent className="p-0">
          <ul className="divide-y text-sm">
            {rows.map((row) => (
              <li key={row.itemId} data-testid="flagged-item" className="space-y-2 px-3 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-medium">{row.quizTitle}</span>
                  <span className="text-xs text-muted-foreground">{roCount(row.students, 'elev', 'elevi')}</span>
                </div>
                <MathContent className="line-clamp-3">{row.statement}</MathContent>
                <p>{row.reasons.map((r) => (row.students > 1 ? `${flagReasonLabel(r.reason)} (${r.students})` : flagReasonLabel(r.reason))).join(' · ')}</p>
                {row.notes.length > 0 && (
                  <ul className="space-y-1 text-muted-foreground">
                    {row.notes.map((note, i) => <li key={i} className="break-words">„{note}”</li>)}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link to={`/admin/quizzes/${row.quizId}?intrebare=${row.itemId}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                    Deschide întrebarea
                  </Link>
                  {row.type !== 'OPEN' && row.reasons.some((r) => r.reason === 'WRONG_KEY') && (
                    <Link
                      to={`/admin/quizzes/${row.quizId}/stats?vezi=intrebari&intrebare=${row.itemId}`}
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      Schimbă răspunsul corect
                    </Link>
                  )}
                  <Button size="sm" variant="ghost" disabled={closing !== null} onClick={() => void close(row.itemId)}>
                    Am verificat
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </HomeSection>
  )
}
