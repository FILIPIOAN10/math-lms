import { Page } from '@/components/Page'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { useParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { Button } from '@/components/ui/button'
import { getSentReport, type ProgressReport } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

/** 7.4: the report the teacher sent for the parents' meeting, as it was sent. */
export function ParentReportPage() {
  const { childId, reportId } = useParams()
  // Another report has another key: the old one never shows while this one loads (lib/useCached).
  const { data: report, error, reload, stale } = useCached<ProgressReport>(`sent-report:${childId}:${reportId}`,
    () => getSentReport(Number(childId), Number(reportId)))
  usePageTitle('Raport pentru ședință')

  return (
    <Page width="read">
      <PageHeader title="Raport pentru ședință"
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: report?.studentName ?? 'Copilul meu', to: `/parent/children/${childId}` }, { label: 'Raport' }]} />
      {error !== null && !report && <ErrorState message={errorMessage(error)} />}
      {stale && <StaleNote onRetry={() => void reload()} />}
      {!report && error === null && <LoadingCards cards={2} />}
      {report && (
        <>
          <ProgressReportView report={report} className="rounded-lg border p-4" />
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Tipărește</Button>
        </>
      )}
    </Page>
  )
}
