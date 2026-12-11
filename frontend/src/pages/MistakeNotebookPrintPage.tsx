import { Link } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { MistakeCard } from '@/components/mistakes/MistakeCard'
import { Button, buttonVariants } from '@/components/ui/button'
import { getMistakeNotebook } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { usePrintData } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { chapterHeading } from '@/lib/mistakeNotebook'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * The notebook to print or save as PDF (the browser's „Salvează ca PDF”): the open mistakes, formulas already typeset
 * by KaTeX, one card never split across pages, no menu (the print rules in index.css hide it).
 */
export function MistakeNotebookPrintPage() {
  usePageTitle('Caietul de greșeli – tipar')
  const loaded = usePrintData(queryKeys.print.mistakes(), () => getMistakeNotebook('open'))
  const notebook = loaded.data
  const error = loaded.error ? errorMessage(loaded.error) : null

  return (
    <div className="print-sheet mx-auto max-w-[210mm] space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link to="/caiet-greseli" className={buttonVariants({ variant: 'outline', size: 'sm' })}>← Înapoi la caiet</Link>
        <Button size="sm" onClick={() => window.print()} disabled={!notebook}>Tipărește / Salvează ca PDF</Button>
      </div>
      <h1 className="text-2xl font-bold">Caietul meu de greșeli</h1>
      {error && <ErrorState message={error} />}
      {notebook && notebook.chapters.length === 0 && <p>Nicio greșeală de lucrat.</p>}
      {notebook?.chapters.map((chapter) => (
        <section key={chapter.code ?? 'none'} className="space-y-3">
          <h2 className="text-lg font-semibold">{chapterHeading(chapter)}</h2>
          {chapter.entries.map((entry) => <MistakeCard key={entry.id} entry={entry} readOnly />)}
        </section>
      ))}
    </div>
  )
}
