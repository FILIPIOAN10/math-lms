import { Page } from '@/components/Page'
import { Link, useParams } from 'react-router-dom'
import { AttemptResultView } from '@/components/AttemptResultView'
import { ErrorState } from '@/components/ErrorState'
import { getAttemptResult, markResultSeen } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { clearFlags } from '@/lib/flags'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'
import { usePageTitle } from '@/lib/usePageTitle'
import { LoadingCards } from '@/components/LoadingCards'
import { useAttemptResult } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/** The student's own result (Q8 backend): score, per-item right/wrong, and the barem after submit. */
export function AttemptResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>()
  // Shown at once on the way back to it, then refreshed (lib/queries).
  const query = useAttemptResult(Number(attemptId), (id) =>
    getAttemptResult(id).then((r) => {
      // A paper with a result is handed in: its "Revin la ea" marks are done with, even when it was handed in by the
      // clock or on another device and the take page never got to drop them.
      clearFlags(r.attemptId)
      // S3: a graded test opened here is no longer "Nou" - and the number next to "Testele mele" drops now.
      if (r.mode === 'TEST' && r.status === 'GRADED') {
        markResultSeen(r.attemptId)
          .then(() => window.dispatchEvent(new Event(NAV_COUNTS_CHANGED)))
          .catch(() => undefined) // only a hint: the result itself is already on screen
      }
      return r
    }),
  )
  const result = query.data
  const error = query.error
  const stale = error !== null && result !== undefined
  usePageTitle(result ? `Rezultat · ${result.quizTitle}` : 'Rezultat')

  return (
    <Page width="read">
      <div className="flex items-center justify-between">
        <Link to="/quizzes" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground hover:underline touch:min-h-11">
          ← Testele mele
        </Link>
      </div>

      {error !== null && !result && <ErrorState message={errorMessage(error)} />}
      {stale && <StaleNote onRetry={() => void query.refetch()} />}
      {!result && error === null && <LoadingCards />}

      {result && <AttemptResultView result={result} />}
    </Page>
  )
}
