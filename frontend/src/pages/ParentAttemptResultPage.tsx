import { Page } from '@/components/Page'
import { Link, useParams } from 'react-router-dom'
import { AttemptResultView } from '@/components/AttemptResultView'
import { ErrorState } from '@/components/ErrorState'
import { ParentSeen } from '@/components/ParentSeen'
import { confirmChildAttemptSeen } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { queryKeys } from '@/lib/queryKeys'
import { usePageTitle } from '@/lib/usePageTitle'
import { LoadingCards } from '@/components/LoadingCards'
import { useChildAttemptResult } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/** A child's result as the parent sees it — same view as the student's, worded for the parent. */
export function ParentAttemptResultPage() {
  const { childId, attemptId } = useParams<{ childId: string; attemptId: string }>()
  // Shown at once on the way back to it, then refreshed (lib/queries).
  const query = useChildAttemptResult(Number(childId), Number(attemptId))
  const result = query.data
  const error = query.error
  const stale = error !== null && result !== undefined
  usePageTitle(result ? `Rezultat · ${result.quizTitle}` : 'Rezultat')

  return (
    <Page width="read">
      <div className="flex items-center justify-between">
        <Link
          to={`/parent/children/${childId}`}
          className="text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          ← Testele copilului
        </Link>
      </div>

      {error !== null && !result && <ErrorState message={errorMessage(error)} />}
      {stale && <StaleNote onRetry={() => void query.refetch()} />}
      {!result && error === null && <LoadingCards />}

      {result?.status === 'GRADED' && result.mode === 'TEST' && (
        <ParentSeen
          seenAt={result.parentSeenAt}
          confirm={() => confirmChildAttemptSeen(Number(childId), result.attemptId)}
          refreshes={queryKeys.parent.attemptResult(Number(childId), Number(attemptId))}
        />
      )}
      {result && <AttemptResultView result={result} audience="parent" />}
    </Page>
  )
}
