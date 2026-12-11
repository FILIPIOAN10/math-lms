import { Page } from '@/components/Page'
import { useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { QuestionBankBrowser } from '@/components/QuestionBankBrowser'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { deleteQuizItem, importBankItems, restoreQuizItem } from '@/lib/api'
import { useQuizzes } from '@/lib/queries'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { toast } from '@/lib/toast'
import { roCount } from '@/lib/format'
import { useConfirm } from '@/components/useConfirm'

/** 4.2 "Banca de întrebări": every question of the teacher's tests, to find and reuse ("Adaugă în testul…"). */
export function AdminQuestionBankPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<number[]>([])
  // The teacher's tests, from the query cache (lib/queries): questions are added only to a draft.
  const quizzesQuery = useQuizzes()
  const quizzes = (quizzesQuery.data ?? []).filter((q) => q.status === 'DRAFT')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  // Each question's test, to name a refused delete.
  const [titles, setTitles] = useState<Record<number, string>>({})
  const { confirm, dialog: confirmDialog } = useConfirm()

  const quizzesFailed = quizzesQuery.error !== null && !quizzesQuery.data
  const loadQuizzes = () => void quizzesQuery.refetch()

  async function add() {
    const quiz = quizzes.find((q) => q.id === Number(target))
    if (!quiz || selected.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const { added } = await importBankItems(quiz.id, selected)
      setSelected([])
      toast({
        message: `${added === 1 ? 'O întrebare adăugată' : `${added} întrebări adăugate`} în „${quiz.title}”.`,
        tone: 'success',
        action: { label: 'Deschide testul', onClick: () => navigate(`/admin/quizzes/${quiz.id}`) },
      })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  /**
   * Deletes the ticked questions from their tests, after one question. A question of a test students already took is
   * refused by the server and named here; the others can come back with „Anulează” for ten minutes.
   */
  async function remove() {
    const ids = [...selected]
    const yes = await confirm({
      title: `Ștergi ${roCount(ids.length, 'întrebare', 'întrebări')}?`,
      body: 'Se scot din testele în care sunt. Întrebările din teste pe care elevii le-au dat deja nu se pot șterge. '
        + 'Ai 10 minute să le aduci înapoi cu „Anulează”.',
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setBusy(true)
    setError(null)
    const deleted: number[] = []
    const failures: string[] = []
    for (const id of ids) {
      try {
        await deleteQuizItem(id)
        deleted.push(id)
      } catch (e) {
        failures.push(`${titles[id] ?? 'Întrebarea'}: ${errorMessage(e)}`)
      }
    }
    setSelected([])
    setBusy(false)
    if (failures.length > 0) setError(failures.join(' · '))
    setReloadKey((k) => k + 1)
    if (deleted.length > 0) {
      toast({
        message: `${deleted.length === 1 ? 'O întrebare ștearsă' : `${roCount(deleted.length, 'întrebare ștearsă', 'întrebări șterse')}`}.`,
        tone: 'success',
        action: {
          label: 'Anulează',
          onClick: () => {
            void Promise.allSettled(deleted.map((id) => restoreQuizItem(id))).then(() => setReloadKey((k) => k + 1))
          },
        },
      })
    }
  }

  return (
    <>
      {confirmDialog}
      <Page width="work" className="pb-24">
        <PageHeader
          title="Banca de întrebări"
          description="Toate întrebările din testele tale. Dificultatea vine din răspunsurile elevilor (sub 10 răspunsuri: nouă); o poți schimba."
          breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, { label: 'Banca de întrebări' }]}
        />
        {error && selected.length === 0 && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <QuestionBankBrowser selected={selected} onSelectedChange={setSelected} reloadKey={reloadKey}
          onItems={(items) => setTitles((prev) => ({ ...prev, ...Object.fromEntries(items.map((i) => [i.itemId, i.quizTitle])) }))} />
      </Page>
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 backdrop-blur md:left-16 lg:left-60" data-testid="bank-add-bar">
          <div className="mx-auto flex max-w-5xl flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-1">
              <Label htmlFor="bank-target">Adaugă {selected.length === 1 ? 'întrebarea bifată' : `cele ${selected.length} întrebări`} în testul</Label>
              <select id="bank-target" className={selectClass} value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Alege o ciornă…</option>
                {quizzes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
              </select>
            </div>
            <Button disabled={!target || busy} onClick={() => void add()}>{busy ? 'Se adaugă…' : 'Adaugă'}</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>Șterge</Button>
            <Button variant="ghost" onClick={() => setSelected([])}>Debifează</Button>
            {quizzesFailed && <LoadFailed message="Ciornele nu s-au încărcat." onRetry={loadQuizzes} />}
            {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
          </div>
        </div>
      )}
    </>
  )
}
