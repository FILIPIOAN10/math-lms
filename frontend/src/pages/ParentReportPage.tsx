import { Page } from '@/components/Page'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { useParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { ParentSeen } from '@/components/ParentSeen'
import { confirmReportSeen } from '@/lib/api'
import { queryKeys } from '@/lib/queryKeys'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { useSentReport } from '@/lib/queries'
import { StaleNote } from '@/components/StaleNote'

/** 7.4: the report the teacher sent for the parents' meeting, as it was sent. */
export function ParentReportPage() {
  const { childId, reportId } = useParams()
  // Another report has another key: the old one never shows while this one loads (lib/queries).
  const query = useSentReport(Number(childId), Number(reportId))
  const { data: report, error } = query
  const stale = error !== null && report !== undefined
  usePageTitle('Raport pentru ședință')

  return (
    <Page width="read">
      <PageHeader title="Raport pentru ședință"
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: report?.studentName ?? 'Copilul meu', to: `/parent/children/${childId}` }, { label: 'Raport' }]} />
      {error !== null && !report && <ErrorState message={errorMessage(error)} />}
      {stale && <StaleNote onRetry={() => void query.refetch()} />}
      {!report && error === null && <LoadingCards cards={2} />}
      {report && (
        <>
          <ProgressReportView report={report} className="rounded-lg border bg-card p-4" />
          <ParentSeen
            seenAt={report.parentSeenAt}
            confirm={() => confirmReportSeen(Number(childId), Number(reportId))}
            refreshes={queryKeys.parent.report(Number(childId), Number(reportId))}
          />
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Tipărește</Button>
        </>
      )}
    </Page>
  )
}
