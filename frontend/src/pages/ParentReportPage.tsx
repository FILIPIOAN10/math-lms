import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { useParams } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { Button } from '@/components/ui/button'
import { getSentReport, type ProgressReport } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'

/** 7.4: the report the teacher sent for the parents' meeting, as it was sent. */
export function ParentReportPage() {
  const { childId, reportId } = useParams()
  const [report, setReport] = useState<ProgressReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  usePageTitle('Raport pentru ședință')

  useEffect(() => {
    let cancelled = false
    // another report: drop the old one at once and ignore its late answer
    setReport(null)
    setError(null)
    getSentReport(Number(childId), Number(reportId))
      .then((r) => !cancelled && setReport(r))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [childId, reportId])

  return (
    <Page width="read">
      <PageHeader title="Raport pentru ședință"
        breadcrumbs={[{ label: 'Acasă', to: '/' }, { label: report?.studentName ?? 'Copilul meu', to: `/parent/children/${childId}` }, { label: 'Raport' }]} />
      {error && <ErrorState message={error} />}
      {!report && !error && <LoadingCards cards={2} />}
      {report && (
        <>
          <ProgressReportView report={report} className="rounded-lg border p-4" />
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Tipărește</Button>
        </>
      )}
    </Page>
  )
}
