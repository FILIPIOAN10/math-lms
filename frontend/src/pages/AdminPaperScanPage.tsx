import { Check } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { Link, useParams } from 'react-router-dom'
import { PaperSheetForm } from '@/components/PaperSheetForm'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  attemptPhotoUrl,
  choosePaperOptionAsTeacher,
  scanPaperFor,
  submitPaperAsTeacher,
  uploadPaperPageAsTeacher,
  type PaperAttempt,
  type PrintRosterRow,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { printPageUrl } from '@/lib/paperPrint'
import { usePaperPrint, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/utils'

/**
 * 7.3 „Scanez lucrările clasei”: the printing's class, who has a sheet in already, and for the others: pick the
 * variant on their sheet, photograph the pages (and tick the grile), hand it in — it lands in the grading queue.
 */
export function AdminPaperScanPage() {
  const { printId } = useParams()
  const id = Number(printId)
  const refresh = useRefresh()
  const infoQuery = usePaperPrint(id)
  const info = infoQuery.data
  // a refused scan start says why here; a list that does not load (or reload) is the query's own error
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (infoQuery.error ? errorMessage(infoQuery.error) : null)
  const [scanning, setScanning] = useState<PaperAttempt | null>(null)
  usePageTitle('Scanez lucrările clasei')

  const reload = () => void refresh(queryKeys.papers.print(id))

  const [starting, setStarting] = useState(false)
  async function start(row: PrintRosterRow, letter: string) {
    if (starting) return
    setStarting(true)
    setError(null)
    try {
      setScanning(await scanPaperFor(id, row.studentId, letter))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setStarting(false)
    }
  }

  if (error && !info) return <Page width="work"><ErrorState message={error} /></Page>
  if (!info) return <Page width="work"><LoadingCards /></Page>

  const done = info.students.filter((s) => s.status && s.status !== 'IN_PROGRESS').length
  return (
    <Page width="work">
      <PageHeader
        title={`Scanez lucrările · ${info.quizTitle}`}
        documentTitle="Scanez lucrările clasei"
        breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, { label: info.quizTitle, to: `/admin/quizzes/${info.quizId}` },
          { label: 'Scanez lucrările' }]}
        description={`${info.className ?? 'Clasa ștearsă'} · ${done} din ${info.students.length} lucrări trimise`}
        actions={(
          <a href={printPageUrl(info.printId, { space: 'm', qr: true, school: '', date: '' })} target="_blank" rel="noreferrer"
            className={buttonVariants({ size: 'sm', variant: 'outline' })}>Retipărește foile</a>
        )}
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {scanning ? (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">{scanning.studentName} · Varianta {scanning.letter}</h2>
          <PaperSheetForm
            paper={scanning}
            uploadPage={(file) => uploadPaperPageAsTeacher(scanning.attemptId, file)}
            choose={(itemId, optionId) => choosePaperOptionAsTeacher(scanning.attemptId, itemId, optionId)}
            submit={() => submitPaperAsTeacher(scanning.attemptId)}
            photoUrl={(photo) => attemptPhotoUrl(scanning.attemptId, scanning.photoItemId!, photo)}
            onSubmitted={() => {
              toast({ message: 'Lucrarea a intrat la corectare.', tone: 'success' })
              setScanning(null)
              reload()
            }}
          />
          <Button variant="ghost" onClick={() => { setScanning(null); reload() }}>Înapoi la listă</Button>
        </section>
      ) : info.students.length === 0 ? (
        <EmptyState title="Niciun elev în clasă" body="Adaugă elevii în clasă, apoi scanează lucrările lor." />
      ) : (
        <ul className="divide-y rounded-lg border bg-card" data-testid="scan-roster">
          {info.students.map((row) => (
            <li key={row.studentId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span>
                {row.status && row.status !== 'IN_PROGRESS' && (
                  <><InlineIcon icon={Check} className="text-success-foreground" /><span className="sr-only">Trimisă: </span></>
                )}{row.name}
                {row.letter && <span className="text-muted-foreground"> · Varianta {row.letter} · {row.pages} pag.</span>}
              </span>
              {row.status && row.status !== 'IN_PROGRESS' ? (
                <Link to={`/admin/grading?attempt=${row.attemptId}`} className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'ml-auto')}>Corectează</Link>
              ) : (
                <span className="ml-auto flex gap-1 touch:gap-2">
                  {(row.letter ? [row.letter] : info.letters).map((letter) => (
                    <Button key={letter} size="sm" variant="outline" disabled={starting} onClick={() => void start(row, letter)}>
                      {info.variants > 1 ? `Scanez · ${letter}` : 'Scanez'}
                    </Button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}
