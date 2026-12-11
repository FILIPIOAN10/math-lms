import { useEffect } from 'react'
import { LoadingRows } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { useAuth } from '@/context/AuthContext'
import { getFormulaSheet } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePrintData } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { groupByChapter } from '@/lib/formulaSheet'
import { usePageTitle } from '@/lib/usePageTitle'

/** The sheet as a compact A4 in two columns (6.5), printed as soon as it is drawn. */
export function FormulaSheetPrintPage() {
  usePageTitle('Fișa de formule')
  const { user } = useAuth()
  const loaded = usePrintData(queryKeys.print.formulas(), () => getFormulaSheet())
  const sheet = loaded.data ?? null
  const error = loaded.error ? errorMessage(loaded.error) : null

  useEffect(() => {
    if (!sheet) return
    const timer = window.setTimeout(() => window.print(), 400) // let the formulas typeset first
    return () => window.clearTimeout(timer)
  }, [sheet])

  if (error) return <p className="p-6">{error}</p>
  if (!sheet) return <div className="p-6"><LoadingRows rows={4} label="Se pregătește fișa…" /></div>

  const firstName = user?.fullName?.split(' ').slice(-1)[0] ?? ''
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-6 text-black print:p-0">
      <h1 className="mb-3 text-lg font-semibold">Fișa de formule{firstName ? ` – ${firstName}` : ''} – EN</h1>
      <div className="columns-2 gap-6 text-sm [column-fill:balance]">
        {groupByChapter(sheet.entries).map((group) => (
          <section key={group.key} className="mb-3 break-inside-avoid-column">
            <h2 className="mb-1 border-b font-semibold">{group.title}</h2>
            {group.entries.map((entry) => (
              <div key={entry.id} className="mb-1 break-inside-avoid">
                <span className="font-medium">{entry.name}: </span>
                <MathContent inline>{entry.latex}</MathContent>
                {entry.note && <span className="text-neutral-600"> ({entry.note})</span>}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
