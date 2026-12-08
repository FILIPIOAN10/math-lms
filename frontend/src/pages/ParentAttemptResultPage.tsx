import { Page } from '@/components/Page'
import { Link, useParams } from 'react-router-dom'
import { AttemptResultView } from '@/components/AttemptResultView'
import { ErrorState } from '@/components/ErrorState'
import { getChildAttemptResult, type AttemptResultViewDto } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { LoadingCards } from '@/components/LoadingCards'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

/** A child's result as the parent sees it — same view as the student's, worded for the parent. */
export function ParentAttemptResultPage() {
  const { childId, attemptId } = useParams<{ childId: string; attemptId: string }>()
  // Shown at once on the way back to it, then refreshed (lib/useCached).
  const { data: result, error, reload, stale } = useCached<AttemptResultViewDto>(
    `child-attempt-result:${childId}:${attemptId}`,
    () => getChildAttemptResult(Number(childId), Number(attemptId)),
  )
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
      {stale && <StaleNote onRetry={() => void reload()} />}
      {!result && error === null && <LoadingCards />}

      {result && <AttemptResultView result={result} audience="parent" />}
    </Page>
  )
}
