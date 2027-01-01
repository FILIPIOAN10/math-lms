import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  createQuizFromTemplate as createRequest,
  deleteQuizTemplate as deleteRequest,
  listQuizTemplates as listRequest,
  type QuizSummary,
  type QuizTemplate,
  type SchoolClass,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { roCount } from '@/lib/format'
import { useQuizTemplates } from '@/lib/queries'
import { FILTER_FROM, matchesQuery } from '@/lib/search'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { cn } from '@/lib/utils'
import { LoadingRows } from '@/components/LoadingCards'

interface Props {
  open: boolean
  onClose: () => void
  classes: SchoolClass[]
  onCreated: (quiz: QuizSummary) => void
  /** Injected in tests. */
  listQuizTemplates?: typeof listRequest
  createQuizFromTemplate?: typeof createRequest
  deleteQuizTemplate?: typeof deleteRequest
}

const keyOf = (t: QuizTemplate) => (t.builtIn ? `b-${t.key}` : `t-${t.id}`)

/**
 * 4.1 "Din șablon": the built-in templates (settings only: an EN mock, a 20-minute test, free practice) and the
 * teacher's own (saved with „Salvează ca șablon”, with their questions). Picked + a title = a draft test, opened next.
 */
export function TemplatePickerDialog({ open, onClose, classes, onCreated, listQuizTemplates = listRequest,
  createQuizFromTemplate = createRequest, deleteQuizTemplate = deleteRequest }: Props) {
  const client = useAppQueryClient()
  const query = useQuizTemplates(listQuizTemplates)
  // a list that cannot be read shows as none, with the reason below
  const templates = query.isError ? [] : (query.data ?? null)
  const [picked, setPicked] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [search, setSearch] = useState('')
  const [classId, setClassId] = useState(classes.length === 1 ? String(classes[0].id) : '')
  const [busy, setBusy] = useState(false)
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (query.isError && !query.isFetching ? errorMessage(query.error) : null)

  const chosen = templates?.find((t) => keyOf(t) === picked) ?? null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      const created = await createQuizFromTemplate(chosen, {
        title: title.trim() || undefined,
        schoolClassId: chosen.builtIn && classId ? Number(classId) : undefined,
      })
      onCreated(created)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove(t: QuizTemplate) {
    if (t.id === null) return
    setError(null)
    try {
      await deleteQuizTemplate(t.id)
      client.setQueryData<QuizTemplate[]>(queryKeys.quizzes.templates(), (list) => (list ?? []).filter((x) => x.id !== t.id))
      if (picked === keyOf(t)) setPicked(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const own = templates?.filter((t) => !t.builtIn) ?? []
  const shownOwn = own.filter((t) => matchesQuery(search, t.title))
  const builtIn = templates?.filter((t) => t.builtIn) ?? []

  function option(t: QuizTemplate) {
    const key = keyOf(t)
    return (
      <li key={key} className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', picked === key && 'border-primary bg-primary/5')}>
        <input type="radio" name="quiz-template" id={key} className="mt-0.5 size-4" checked={picked === key}
          onChange={() => {
            setPicked(key)
            setTitle(t.title)
          }} />
        <label htmlFor={key} className="min-w-0 flex-1">
          <span className="block font-medium">{t.title}</span>
          <span className="block text-xs text-muted-foreground">
            {t.builtIn ? t.description
              : [roCount(t.questions, 'întrebare', 'întrebări'), t.timeLimitMinutes ? `${t.timeLimitMinutes} min` : 'fără timp'].join(' · ')}
          </span>
        </label>
        {!t.builtIn && (
          <Button type="button" size="xs" variant="ghost" onClick={() => void remove(t)} aria-label={`Șterge șablonul ${t.title}`}>
            Șterge
          </Button>
        )}
      </li>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Test nou din șablon"
      description="Testul nou e o ciornă: îl modifici, apoi îl publici.">
      <form className="space-y-4" onSubmit={submit}>
        {templates === null && <LoadingRows label="Se încarcă…" />}
        {templates !== null && (
          <>
            <section className="space-y-2">
              <h3 className="text-sm font-medium">Șabloanele tale</h3>
              {own.length === 0
                ? <p className="text-sm text-muted-foreground">Niciun șablon încă. Din meniul unui test: „Salvează ca șablon”.</p>
                : (
                  <>
                    {own.length >= FILTER_FROM && (
                      <Input type="search" aria-label="Caută șablon" placeholder="Caută șablon" value={search}
                        onChange={(e) => setSearch(e.target.value)} />
                    )}
                    {shownOwn.length === 0 && <p className="text-sm text-muted-foreground">Niciun șablon cu titlul acesta.</p>}
                    <ul className="max-h-80 space-y-2 overflow-y-auto" data-testid="own-templates">{shownOwn.map(option)}</ul>
                  </>
                )}
            </section>
            <section className="space-y-2">
              <h3 className="text-sm font-medium">Gata făcute</h3>
              <ul className="space-y-2">{builtIn.map(option)}</ul>
            </section>
          </>
        )}

        {chosen && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="template-title">Titlul testului</Label>
              <Input id="template-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            </div>
            {chosen.builtIn && (
              <div className="space-y-1">
                <Label htmlFor="template-class">Clasa</Label>
                <select id="template-class" className={selectClass} value={classId} onChange={(e) => setClassId(e.target.value)}>
                  <option value="">Toți elevii</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Renunță</Button>
          <Button type="submit" disabled={!chosen || busy}>{busy ? 'Se creează…' : 'Creează testul'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
