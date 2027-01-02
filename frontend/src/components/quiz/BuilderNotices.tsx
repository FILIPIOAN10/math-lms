import { Button } from '@/components/ui/button'
import type { QuizDetail, QuizSummary } from '@/lib/api'

/** What stands in the way of the open test: an archived class, papers already handed in, grile without an answer. */
export function BuilderNotices({ quiz, ofArchive, unanswered, baremOn, onDuplicate, onChooseClass, onReadBarem }: {
  quiz: QuizDetail
  /** The test as the list has it, when its class is in the archive. */
  ofArchive: QuizSummary | null
  /** The numbers of the grile without a right answer. */
  unanswered: string[]
  baremOn: boolean
  onDuplicate: () => void
  onChooseClass: (quiz: QuizSummary) => void
  onReadBarem: () => void
}) {
  return (
    <>
      {ofArchive && (
        <div data-testid="quiz-archived"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
          <p className="min-w-0 flex-1 basis-56">
            Testul e al clasei „{ofArchive.schoolClassName}”, care e în arhivă.{' '}
            {quiz.taken
              ? 'Elevii l-au dat deja, așa că îi mai poți corecta doar textele. Ca să-l dai altei clase, copiază-l.'
              : 'Ca să-l dai, alege-i altă clasă.'}
          </p>
          {quiz.taken
            ? <Button size="sm" onClick={onDuplicate}>Copiază și editează</Button>
            : <Button size="sm" onClick={() => onChooseClass(ofArchive)}>Alege clasa</Button>}
        </div>
      )}
      {quiz.taken && !ofArchive && (
        <div data-testid="quiz-taken"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
          <p className="min-w-0 flex-1 basis-56">
            Elevii au dat deja acest test, așa că nu mai poți adăuga sau șterge întrebări și nici schimba punctajele.
            Poți corecta doar textele, cu „Editează”.
          </p>
          <Button size="sm" onClick={onDuplicate}>Copiază și editează</Button>
        </div>
      )}
      {unanswered.length > 0 && (
        <div data-testid="unanswered-grile"
             className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
          <p>
            {unanswered.length === 1 ? '1 grilă nu are' : `${unanswered.length} grile nu au`} încă răspunsul corect:{' '}
            {unanswered.join(', ')}. Testul nu se poate publica până atunci.
          </p>
          {baremOn && (
            <Button size="sm" onClick={onReadBarem}>Barem din poze (AI)</Button>
          )}
        </div>
      )}
    </>
  )
}
