import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { FollowUpComparison as Comparison, FollowUpPair } from '@/lib/api'
import { roCount } from '@/lib/format'

/**
 * „Test asemănător”, did it stick: on the paper of a similar test, each question next to the old paper's question it
 * stood in for, points then and now; on any paper, the similar tests made from it and how each went. Nothing for an
 * ordinary paper. The API call is passed in, so the card is tested without the network.
 */
export function FollowUpComparison({ attemptId, load, onOpenPaper }: {
  attemptId: number
  load: (attemptId: number) => Promise<Comparison>
  onOpenPaper: (attemptId: number) => void
}) {
  const [data, setData] = useState<{ attemptId: number; comparison: Comparison } | null>(null)

  useEffect(() => {
    let live = true
    load(attemptId)
      .then((comparison) => live && setData({ attemptId, comparison }))
      .catch(() => undefined) // the paper works without it
    return () => {
      live = false
    }
  }, [attemptId, load])

  // A paper opened after this one keeps nothing of it while its own answer is on the way.
  const comparison = data?.attemptId === attemptId ? data.comparison : null
  if (!comparison) return null
  const { followsUp, followUps } = comparison
  return (
    <>
      {followsUp && (
        <Card data-testid="follow-up-comparison">
          <CardContent className="space-y-2 py-3">
            <p className="font-medium">Comparat cu „{followsUp.quizTitle}”</p>
            <p className="text-sm">{summary(followsUp.understood, followsUp.total, followsUp.pairs)}</p>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 font-normal">Întrebarea (atunci → acum)</th>
                  <th className="py-1 font-normal">Atunci</th>
                  <th className="py-1 font-normal">Acum</th>
                </tr>
              </thead>
              <tbody>
                {followsUp.pairs.map((p) => (
                  <tr key={`${p.oldNumber}-${p.newNumber}`} className="border-t">
                    <td className="py-1" title={p.oldStatement}>{`${p.oldNumber} → ${p.newNumber}`}</td>
                    <td className="py-1">{`${p.oldAwarded} / ${p.oldPoints} p`}</td>
                    <td className="py-1"><Now pair={p} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => onOpenPaper(followsUp.attemptId)}
                      aria-label={`Deschide lucrarea din „${followsUp.quizTitle}”`}>
                Deschide lucrarea veche
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {followUps.length > 0 && (
        <Card data-testid="follow-ups">
          <CardContent className="space-y-2 py-3">
            <p className="font-medium">Teste asemănătoare făcute din această lucrare</p>
            <ul className="space-y-1 text-sm">
              {followUps.map((t) => (
                <li key={t.quizId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {`„${t.quizTitle}”: `}
                    {t.attemptId === null
                      ? `nu l-a rezolvat încă (${roCount(t.total, 'întrebare', 'întrebări')})`
                      : `s-a prins la ${t.understood} din ${roCount(t.total, 'întrebare', 'întrebări')}`
                        + (t.status === 'SUBMITTED' ? ' (lucrarea e încă de corectat)' : '')}
                  </span>
                  {t.attemptId !== null && (
                    <Button size="sm" variant="outline" onClick={() => onOpenPaper(t.attemptId!)}
                            aria-label={`Deschide lucrarea din „${t.quizTitle}”`}>
                      Deschide lucrarea
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  )
}

function Now({ pair: p }: { pair: FollowUpPair }) {
  if (p.newAwarded === null) return <span className="text-muted-foreground">de corectat</span>
  const full = p.newAwarded === p.newPoints
  return (
    <span className={full ? 'text-success-foreground' : 'text-destructive'}>
      {`${p.newAwarded} / ${p.newPoints} p ${full ? '✓ s-a prins' : '✗ încă nu'}`}
    </span>
  )
}

function summary(understood: number, total: number, pairs: FollowUpPair[]): string {
  const pending = pairs.filter((p) => p.newAwarded === null).length
  return `S-a prins la ${understood} din ${roCount(total, 'întrebare', 'întrebări')}`
    + (pending > 0 ? ` (${pending} încă de corectat).` : '.')
}
