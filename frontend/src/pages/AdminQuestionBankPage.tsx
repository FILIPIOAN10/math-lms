import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { LoadFailed } from '@/components/LoadFailed'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { QuestionBankBrowser } from '@/components/QuestionBankBrowser'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { importBankItems, listQuizzes, type QuizSummary } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { toast } from '@/lib/toast'

/** 4.2 "Banca de întrebări": every question of the teacher's tests, to find and reuse ("Adaugă în testul…"). */
export function AdminQuestionBankPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<number[]>([])
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([])
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [quizzesFailed, setQuizzesFailed] = useState(false)
  const loadQuizzes = () => {
    setQuizzesFailed(false)
    listQuizzes().then((list) => setQuizzes(list.filter((q) => q.status === 'DRAFT'))).catch(() => setQuizzesFailed(true))
  }
  useEffect(loadQuizzes, [])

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

  return (
    <>
      <Page width="work" className="pb-24">
        <PageHeader
          title="Banca de întrebări"
          description="Toate întrebările din testele tale. Dificultatea vine din răspunsurile elevilor (sub 10 răspunsuri: nouă); o poți schimba."
          breadcrumbs={[{ label: 'Teste', to: '/admin/quizzes' }, { label: 'Banca de întrebări' }]}
        />
        <QuestionBankBrowser selected={selected} onSelectedChange={setSelected} />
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
            <Button variant="ghost" onClick={() => setSelected([])}>Debifează</Button>
            {quizzesFailed && <LoadFailed message="Ciornele nu s-au încărcat." onRetry={loadQuizzes} />}
            {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
          </div>
        </div>
      )}
    </>
  )
}
