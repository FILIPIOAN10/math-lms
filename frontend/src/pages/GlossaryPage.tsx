import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { EnChapterSelect } from '@/components/EnChapterSelect'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { OfflineStrip } from '@/components/OfflineStrip'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/useConfirm'
import { useAuth } from '@/context/AuthContext'
import { addGlossaryTerm, deleteGlossaryTerm, updateGlossaryTerm, type GlossaryTerm } from '@/lib/api'
import { rootsOf } from '@/lib/enChapters'
import { errorMessage } from '@/lib/errors'
import { useOfflineCopy } from '@/lib/offlineCopy'
import { useEnChapters, useGlossary, useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { matchesQuery } from '@/lib/search'
import { toast } from '@/lib/toast'

/**
 * „Dicționar”: every term of the lessons with its meaning, in alphabetical order, searched as you type. The admin adds
 * and corrects them here. `?termen=ID` (the search, Ctrl+K) shows that one.
 */
export function GlossaryPage() {
  const { user } = useAuth()
  const admin = user?.role === 'ADMIN'
  const glossary = useGlossary()
  const offlineSince = useOfflineCopy(queryKeys.glossary.all(), glossary.refetch)
  const refresh = useRefresh()
  const [params, setParams] = useSearchParams()
  const [typed, setTyped] = useState('')
  const [editing, setEditing] = useState<GlossaryTerm | 'new' | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()
  const terms = useMemo(
    () => glossary.data?.toSorted((a, b) => a.term.localeCompare(b.term, 'ro')),
    [glossary.data],
  )
  const wanted = terms?.find((t) => t.id === Number(params.get('termen')))
  const query = wanted ? wanted.term : typed
  const shown = wanted ? [wanted] : (terms ?? []).filter((t) => matchesQuery(query, t.term, t.definition))

  async function remove(term: GlossaryTerm) {
    const yes = await confirm({ title: `Ștergi „${term.term}” din dicționar?`, confirmLabel: 'Șterge termenul', destructive: true })
    if (!yes) return
    try {
      await deleteGlossaryTerm(term.id)
      await refresh(queryKeys.glossary.all())
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    }
  }

  return (
    <Page width="read">
      <PageHeader
        title="Dicționar"
        description="Ce înseamnă cuvintele din lecții și din teste."
        breadcrumbs={user?.role === 'STUDENT' ? [{ label: 'Exersez', to: '/exersez' }, { label: 'Dicționar' }]
          : [{ label: 'Capitole EN', to: admin ? '/admin/en-chapters' : '/capitole' }, { label: 'Dicționar' }]}
        actions={admin && <Button onClick={() => setEditing('new')}>Adaugă termen</Button>}
      />
      <OfflineStrip since={offlineSince}>Termenii sunt cei de la ultima citire pe acest dispozitiv.</OfflineStrip>
      {glossary.error && !terms && <ErrorState message={errorMessage(glossary.error)} />}
      {!terms && !glossary.error && <LoadingCards />}
      {terms?.length === 0 && (
        <EmptyState title="Dicționarul e gol" body={admin ? 'Adaugă primul termen, de exemplu „ipotenuză”.' : 'Profesorul n-a adăugat încă termeni.'} />
      )}
      {terms && terms.length > 0 && (
        <>
          <Input type="search" aria-label="Caută un termen" placeholder="Caută un termen…" value={query}
                 onChange={(e) => {
                   setTyped(e.target.value)
                   if (params.has('termen')) setParams({}, { replace: true })
                 }} />
          {shown.length === 0 && <p role="status" className="text-sm text-muted-foreground">Niciun termen găsit.</p>}
          <Card className="py-0">
            <CardContent className="divide-y">
              {shown.map((term) => (
                <article key={term.id} data-testid="glossary-row" className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="font-semibold">{term.term}</h2>
                    <MathContent>{term.definition}</MathContent>
                    {term.chapterId !== null && (
                      <Link to={`/capitole/${term.chapterId}`} className="inline-block py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                        Vezi capitolul {term.chapterCode}
                      </Link>
                    )}
                  </div>
                  {admin && (
                    <RowMenu label={`Mai multe acțiuni pentru „${term.term}”`} items={[
                      { label: 'Editează', onClick: () => setEditing(term) },
                      { label: 'Șterge', destructive: true, onClick: () => void remove(term) },
                    ]} />
                  )}
                </article>
              ))}
            </CardContent>
          </Card>
        </>
      )}
      {editing !== null && <TermDialog term={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {confirmDialog}
    </Page>
  )
}

function TermDialog({ term, onClose }: { term: GlossaryTerm | null; onClose: () => void }) {
  const refresh = useRefresh()
  const chapters = rootsOf(useEnChapters().data ?? [])
  const [name, setName] = useState(term?.term ?? '')
  const [definition, setDefinition] = useState(term?.definition ?? '')
  const [chapter, setChapter] = useState(term?.chapterId ? String(term.chapterId) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const input = { term: name.trim(), definition: definition.trim(), chapterId: chapter ? Number(chapter) : null }
    try {
      await (term ? updateGlossaryTerm(term.id, input) : addGlossaryTerm(input))
      await refresh(queryKeys.glossary.all())
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={term ? 'Editează termenul' : 'Termen nou'}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="glossary-term">Termen</Label>
          <Input id="glossary-term" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoFocus />
          <p className="text-xs text-muted-foreground">Scrie-l cum apare în lecții: exact forma aceasta se poate apăsa acolo.</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="glossary-definition">Ce înseamnă</Label>
          <Textarea id="glossary-definition" value={definition} rows={3} maxLength={1000} onChange={(e) => setDefinition(e.target.value)} />
          {definition.includes('$') && <MathContent className="rounded-lg bg-muted px-3 py-2 text-sm">{definition}</MathContent>}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="glossary-chapter">Capitolul (opțional)</Label>
          <EnChapterSelect id="glossary-chapter" value={chapter} onChange={setChapter} chapters={chapters} emptyLabel="— fără capitol —" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || name.trim().length < 2 || definition.trim() === ''}>{busy ? 'Se salvează…' : 'Salvează'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
