import { Page } from '@/components/Page'
import { useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { StudyPlanView } from '@/components/StudyPlanView'
import { getChildStudyPlan, listMyChildren, type StudyPlan } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

/**
 * „Planul până la EN" of a parent's child, to read: the target the child picked, where they stand (and whether they
 * are behind), the estimate day by day and the weeks. No buttons: the target is the child's to pick.
 */
export function ParentStudyPlanPage() {
  const childId = Number(useParams<{ childId: string }>().childId)
  // Shown at once on the way back to it, then refreshed (lib/useCached).
  const { data: plan, error, reload, stale } = useCached<StudyPlan>(`child-study-plan:${childId}`,
    () => getChildStudyPlan(childId))
  // Only for the title: the page still works without the name (a failed load just leaves "Copilul meu").
  const { data: children } = useCached('parent:children', listMyChildren)

  const name = children?.find((c) => c.id === childId)?.fullName ?? 'Copilul meu'
  return (
    <Page width="read">
      <PageHeader
        title={`Planul EN — ${name}`}
        description="Ținta aleasă de copil și ce are de lucrat până la examen, săptămână de săptămână."
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: name, to: `/parent/children/${childId}` }, { label: 'Planul EN' }]}
      />
      {error !== null && !plan && <ErrorState message={errorMessage(error)} />}
      {stale && <StaleNote onRetry={() => void reload()} />}
      {!plan && error === null && <LoadingCards />}
      {plan && <StudyPlanView plan={plan} own={false} />}
    </Page>
  )
}
