import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { LoadingRows } from '@/components/LoadingCards'
import { useParams, useSearchParams } from 'react-router-dom'
import { ProgressReportView } from '@/components/reports/ProgressReportView'
import { listClassReports, previewReport, type ProgressReport } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePageTitle } from '@/lib/usePageTitle'

/** 7.4 „Descarcă toate”: every student's report on its own A4 page, then the print dialog (save as PDF or print). */
export function PrintReportsPage() {
  const classId = Number(useParams().classId)
  const [params] = useSearchParams()
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const [reports, setReports] = useState<ProgressReport[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  usePageTitle('Rapoarte pentru ședință')

  useEffect(() => {
    let cancelled = false
    listClassReports(classId, from, to)
      .then((rows) => Promise.all(rows.map((row) => previewReport(classId, row.studentId, from, to))))
      .then((list) => !cancelled && setReports(list))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [classId, from, to])

  useEffect(() => {
    if (!reports || reports.length === 0) return
    const timer = window.setTimeout(() => window.print(), 600)
    return () => window.clearTimeout(timer)
  }, [reports])

  if (error) return <p className="p-6">{error}</p>
  if (!reports) return <div className="p-6"><LoadingRows rows={4} label="Se pregătesc rapoartele…" /></div>
  if (reports.length === 0) {
    return <div className="p-6"><EmptyState title="Niciun raport de tipărit" body="Clasa nu are elevi cu rapoarte în perioada aleasă." /></div>
  }
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-6 print:max-w-none print:p-0" data-testid="print-reports">
      <style>{'@page { size: A4; margin: 12mm; } @media print { body { background: white; } }'}</style>
      {reports.map((report, i) => (
        <ProgressReportView key={report.studentId} report={report} className={i > 0 ? 'break-before-page pt-6 print:pt-0' : undefined} />
      ))}
    </div>
  )
}
