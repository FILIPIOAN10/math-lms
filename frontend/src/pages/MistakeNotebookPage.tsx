import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyArt } from '@/components/EmptyArt'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { MistakeCard } from '@/components/mistakes/MistakeCard'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getMistakeNotebook, type MistakeNotebook, type MistakeSourceName, type MistakeStatus } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { chapterHeading } from '@/lib/mistakeNotebook'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/utils'

const STATUSES: { value: MistakeStatus; label: string }[] = [
  { value: 'open', label: 'De lucrat' },
  { value: 'learned', label: 'Învățate' },
  { value: 'all', label: 'Toate' },
]

const SOURCES: { value: MistakeSourceName | ''; label: string }[] = [
  { value: '', label: 'Toate sursele' },
  { value: 'TEST', label: 'Teste' },
  { value: 'REVIEW', label: 'Recapitulare' },
  { value: 'PRACTICE', label: 'Exersare' },
]

/**
 * Caietul meu de greșeli (6.1): every question the student got wrong, by EN chapter, with their answer, the solution
 * (once the test has no retake left), the teacher's comment and „Reîncearcă”. Two right answers on different days and
 * a mistake moves to „Învățate”.
 */
export function MistakeNotebookPage() {
  usePageTitle('Caietul meu de greșeli')
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') as MistakeStatus | null) ?? 'open'
  const source = (params.get('source') ?? '') as MistakeSourceName | ''
  const [notebook, setNotebook] = useState<MistakeNotebook | null>(null)
  const [error, setError] = useState<string | null>(null)

  // only the answer for the tab now open counts
  const latest = useRef(0)
  const load = useCallback(() => {
    const mine = ++latest.current
    getMistakeNotebook(status)
      .then((n) => {
        if (latest.current !== mine) return
        setError(null)
        setNotebook(n)
      })
      .catch((e) => latest.current === mine && setError(errorMessage(e)))
  }, [status])

  useEffect(() => {
    // another tab: never show the previous tab's mistakes while this one loads
    setNotebook(null)
    setError(null)
    load()
  }, [load])

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const chapters = (notebook?.chapters ?? [])
    .map((c) => ({ ...c, entries: c.entries.filter((e) => !source || e.source === source) }))
    .filter((c) => c.entries.length > 0)

  return (
    <div className="p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        <PageHeader
          title="Caietul meu de greșeli"
          description="Greșelile din teste, recapitulare și exersare, pe capitole EN. Rezolv-o corect de 2 ori, în zile diferite, și trece la „Învățate”."
          actions={
            <Link to="/caiet-greseli/tipar" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Descarcă PDF
            </Link>
          }
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtre">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={status === s.value}
              onClick={() => setFilter('status', s.value === 'open' ? '' : s.value)}
              className={cn(buttonVariants({ size: 'sm', variant: status === s.value ? 'default' : 'outline' }))}
            >
              {s.label}
              {notebook && s.value === 'open' && status === 'open' ? ` (${notebook.open})` : ''}
            </button>
          ))}
          <select
            aria-label="Sursa"
            value={source}
            onChange={(e) => setFilter('source', e.target.value)}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          >
            {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>

        {error && <ErrorState message={error} />}
        {!notebook && !error && <LoadingCards />}
        {notebook && chapters.length === 0 && (
          <Card data-testid="mistakes-empty">
            <CardContent className="flex flex-col items-center space-y-3 py-6 text-center">
              <EmptyArt symbol="✓" />
              <p className="text-muted-foreground">
                {status === 'learned'
                  ? 'Încă nu ai greșeli învățate. Reîncearcă-le pe cele de lucrat.'
                  : 'Nicio greșeală de lucrat aici. Bravo!'}
              </p>
            </CardContent>
          </Card>
        )}
        {chapters.map((chapter) => (
          <section key={chapter.code ?? 'none'} className="space-y-3" aria-label={chapter.title}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{chapterHeading(chapter)}</h2>
              {chapter.chapterId !== null && (
                <Link
                  to={`/capitole/${chapter.chapterId}/exersare`}
                  className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'ml-auto')}
                >
                  Exersează tot capitolul
                </Link>
              )}
            </div>
            {chapter.entries.map((entry) => (
              <MistakeCard key={entry.id} entry={entry} onChanged={(r) => r.learned && load()} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
