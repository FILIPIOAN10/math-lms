import { Button } from '@/components/ui/button'
import type { AdminAttemptDetail } from '@/lib/api'

/** The end of an open paper: the final grade, alone or on to the next paper - or the way back from one already given. */
export function FinishPaper({ paper, allGraded, finalizing, othersWaiting, onFinish, onReopen }: {
  paper: AdminAttemptDetail
  /** Every question with a written answer has its points. */
  allGraded: boolean
  finalizing: boolean
  /** How many other papers wait for a grade. */
  othersWaiting: number
  onFinish: (then: 'list' | 'next') => void
  onReopen: () => void
}) {
  return (
    <>
      {/* A test of grile only has nothing to correct: the server marked it. */}
      {paper.status === 'GRADED' && paper.items.some((i) => i.type === 'OPEN') && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={onReopen} data-testid="grade-reopen">
            Redeschide lucrarea
          </Button>
        </div>
      )}

      {paper.status === 'SUBMITTED' && (
        <div className="space-y-2">
          {!allGraded && (
            <p data-testid="grade-finalize-why" className="text-right text-sm text-muted-foreground">
              Notează toate întrebările cu rezolvare ca să poți finaliza.
            </p>
          )}
          {/* One main button: with papers still waiting it is "finish and go on"; finishing alone is the quiet one. */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant={othersWaiting > 0 ? 'ghost' : 'default'}
              onClick={() => onFinish('list')}
              disabled={!allGraded || finalizing}
              data-testid="grade-finalize"
            >
              {finalizing ? 'Se finalizează...' : othersWaiting > 0 ? 'Doar finalizează' : 'Finalizează nota'}
            </Button>
            {othersWaiting > 0 && (
              <Button onClick={() => onFinish('next')} disabled={!allGraded || finalizing} data-testid="grade-finalize-next">
                Finalizează și treci la următoarea ({othersWaiting} {othersWaiting === 1 ? 'rămasă' : 'rămase'})
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
