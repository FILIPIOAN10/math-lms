import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { LoadingRows } from '@/components/LoadingCards'
import { getChildYear, getMyYear } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePrintData } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { diplomaLines, quietYear, yearLabel } from '@/lib/schoolYearSummary'
import { usePageTitle } from '@/lib/usePageTitle'

/** The year on one A4 page to hang on the wall, printed as soon as it is drawn; the teacher signs it by hand. */
export function PrintDiplomaPage() {
  const { childId } = useParams()
  usePageTitle('Diplomă')
  const loaded = usePrintData(queryKeys.print.diploma(childId ?? null),
    () => (childId === undefined ? getMyYear() : getChildYear(Number(childId))))
  const year = loaded.data ?? null
  const ready = year !== null && !quietYear(year)

  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => window.print(), 400)
    return () => window.clearTimeout(timer)
  }, [ready])

  if (loaded.error) return <p className="p-6">{errorMessage(loaded.error)}</p>
  if (!year) return <div className="p-6"><LoadingRows rows={4} label="Se pregătește diploma…" /></div>
  if (!ready) {
    return <div className="p-6"><EmptyState title="Diploma nu e gata" body="Apare după primul test sau prima recapitulare din anul acesta." /></div>
  }
  return (
    <main className="mx-auto max-w-[210mm] bg-white p-6 text-black print:max-w-none print:p-0">
      <style>{'@page { size: A4; margin: 15mm; } @media print { body { background: white; } }'}</style>
      <div className="flex min-h-[260mm] flex-col items-center justify-between border-4 border-double border-black p-12 text-center" data-testid="diploma">
        <div className="space-y-2">
          <h1 className="text-5xl font-bold tracking-wide">Diplomă</h1>
          <p className="text-lg">pentru munca la matematică în anul școlar {yearLabel(year.startYear)}</p>
        </div>
        <p className="text-4xl font-semibold">{year.studentName}</p>
        <ul className="space-y-2 text-lg">
          {diplomaLines(year).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <div className="flex w-full justify-between pt-8 text-sm">
          <p>Data ____________________</p>
          <p>Profesor ____________________</p>
        </div>
      </div>
    </main>
  )
}
