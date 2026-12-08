import { DataTable, Td, Th, Tr } from '@/components/DataTable'
import { useEffect, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { FollowUpComparison as Comparison, FollowUpPair } from '@/lib/api'
import { roCount } from '@/lib/format'
import { useConfirm } from '@/components/useConfirm'
import { deleteQuizzesAsking } from '@/lib/deleteQuizzes'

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
  const [failedFor, setFailedFor] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  // Similar tests ticked, for one delete of several.
  const [ticked, setTicked] = useState<number[]>([])
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()

  useEffect(() => {
    let live = true
    setFailedFor(null)
    load(attemptId)
      .then((comparison) => live && setData({ attemptId, comparison }))
      .catch(() => live && setFailedFor(attemptId)) // the paper works without it, but says it is missing
    return () => {
      live = false
    }
  }, [attemptId, load, attempt])

  // A paper opened after this one keeps nothing of it while its own answer is on the way.
  const comparison = data?.attemptId === attemptId ? data.comparison : null
  if (failedFor === attemptId) {
    return <LoadFailed message="Comparația cu testul asemănător nu s-a încărcat." onRetry={() => setAttempt((n) => n + 1)} />
  }
  if (!comparison) return null
  const { followsUp, followUps } = comparison
  const allTicked = followUps.length > 0 && followUps.every((t) => ticked.includes(t.quizId))

  async function removeTicked() {
    setDeleteError(null)
    const chosen = followUps.filter((t) => ticked.includes(t.quizId)).map((t) => ({ id: t.quizId, title: t.quizTitle }))
    const { asked, failures } = await deleteQuizzesAsking(chosen, confirm)
    if (!asked) return
    setTicked([])
    if (failures.length > 0) setDeleteError(failures.join(' · '))
    setAttempt((n) => n + 1) // the list again, without the ones gone
  }

  return (
    <>
      {confirmDialog}
      {followsUp && (
        <Card data-testid="follow-up-comparison">
          <CardContent className="space-y-2 py-3">
            <p className="font-medium">Comparat cu „{followsUp.quizTitle}”</p>
            <p className="text-sm">{summary(followsUp.understood, followsUp.total, followsUp.pairs)}</p>
            <DataTable label="Întrebările comparate">
                <thead>
                  <tr>
                    <Th>Întrebarea (atunci → acum)</Th>
                    <Th>Atunci</Th>
                    <Th>Acum</Th>
                  </tr>
                </thead>
                <tbody>
                  {followsUp.pairs.map((p) => (
                    <Tr key={`${p.oldNumber}-${p.newNumber}`}>
                      <Td title={p.oldStatement}>{`${p.oldNumber} → ${p.newNumber}`}</Td>
                      <Td>{`${p.oldAwarded} / ${p.oldPoints} p`}</Td>
                      <Td><Now pair={p} /></Td>
                    </Tr>
                  ))}
                </tbody>
              </DataTable>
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
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-primary" checked={allTicked}
                       onChange={() => setTicked(allTicked ? [] : followUps.map((t) => t.quizId))} />
                Selectează toate
              </label>
              {ticked.length > 0 && (
                <>
                  <span className="text-muted-foreground">{roCount(ticked.length, 'test selectat', 'teste selectate')}</span>
                  <Button size="sm" variant="destructive" onClick={() => void removeTicked()}>Șterge selectate</Button>
                  <Button size="sm" variant="ghost" onClick={() => setTicked([])}>Deselectează</Button>
                </>
              )}
            </div>
            {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
            <ul className="space-y-1 text-sm">
              {followUps.map((t) => (
                <li key={t.quizId} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-start gap-2">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary"
                           aria-label={`Selectează ${t.quizTitle}`} checked={ticked.includes(t.quizId)}
                           onChange={() => setTicked((old) => old.includes(t.quizId) ? old.filter((id) => id !== t.quizId) : [...old, t.quizId])} />
                    <span>
                    {`„${t.quizTitle}”: `}
                    {t.attemptId === null
                      ? `nu l-a rezolvat încă (${roCount(t.total, 'întrebare', 'întrebări')})`
                      : `s-a prins la ${t.understood} din ${roCount(t.total, 'întrebare', 'întrebări')}`
                        + (t.status === 'SUBMITTED' ? ' (lucrarea e încă de corectat)' : '')}
                    </span>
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
