import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { listSchoolQuizzes as listRequest, type SchoolQuiz } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { LoadingRows } from '@/components/LoadingCards'

interface Props {
  onClose: () => void
  /** Makes a copy of the test in the teacher's own tests (and opens it). */
  onCopy: (quiz: SchoolQuiz) => Promise<void>
  /** Injected in tests. */
  list?: typeof listRequest
}

/** 7.5 „Teste ale școlii”: what the colleagues of the school shared - read, copied, never changed. */
export function SchoolQuizzesDialog({ onClose, onCopy, list = listRequest }: Props) {
  const [quizzes, setQuizzes] = useState<SchoolQuiz[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copying, setCopying] = useState<number | null>(null)

  useEffect(() => {
    list().then(setQuizzes).catch((e) => setError(errorMessage(e)))
  }, [list])

  async function copy(quiz: SchoolQuiz) {
    setCopying(quiz.id)
    setError(null)
    try {
      await onCopy(quiz)
    } catch (e) {
      setError(errorMessage(e))
      setCopying(null)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Teste ale școlii"
      description="Testele pe care colegii din școala ta le-au partajat. Le poți copia în testele tale și schimba copia.">
      <div className="space-y-3">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {quizzes === null && !error && <LoadingRows label="Se încarcă…" />}
        {quizzes?.length === 0 && <p className="text-sm text-muted-foreground">Niciun coleg nu a partajat încă un test.</p>}
        <ul className="divide-y rounded-md border" data-testid="school-quizzes">
          {quizzes?.map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{q.title}</span>
                <span className="block text-xs text-muted-foreground">
                  de prof. {q.author} · {roCount(q.questions, 'întrebare', 'întrebări')}
                </span>
              </span>
              <Button size="sm" variant="outline" disabled={copying !== null} onClick={() => void copy(q)}
                      aria-label={`Copiază „${q.title}” în testele mele`}>
                Copiază
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
