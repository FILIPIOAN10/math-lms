import { useRef, useState } from 'react'
import type { RowMenuItem } from '@/components/RowMenu'
import {
  grantExtraAttempt, setAssignmentOverride,
  type AssignmentStudentStatus, type AssignmentSummary, type QuizSummary,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'

/**
 * What a teacher can change on a homework for one student only: their own deadline, an excuse, one more attempt.
 * `movingFor` is the student whose deadline is being picked (the page shows the dialog).
 */
export function useStudentExceptions({ quizzes, onStatus, onDone, onError, reload }: {
  quizzes: QuizSummary[]
  /** The refreshed hand-in list. */
  onStatus: (rows: AssignmentStudentStatus[]) => void
  onDone: (message: string) => void
  onError: (message: string | null) => void
  reload: () => Promise<unknown>
}) {
  const [movingFor, setMovingFor] = useState<{ assignment: AssignmentSummary; student: AssignmentStudentStatus } | null>(null)
  // one student action at a time: a second click from the menu (e.g. „+1 încercare” twice) is ignored while one runs
  const acting = useRef(false)

  /** One student's exception; the answer is the refreshed hand-in list, and the counts on the card follow. */
  async function setOverride(a: AssignmentSummary, s: AssignmentStudentStatus, dueAt: string | null, excused: boolean,
                             done: string) {
    if (acting.current) return
    acting.current = true
    onError(null)
    try {
      onStatus(await setAssignmentOverride(a.id, s.studentId, { dueAt, excused }))
      onDone(done)
      await reload()
    } catch (e) {
      onError(errorMessage(e))
    } finally {
      acting.current = false
    }
  }

  async function grantOne(s: AssignmentStudentStatus) {
    if (s.attemptId === null || acting.current) return
    acting.current = true
    onError(null)
    try {
      const { attemptsAllowed } = await grantExtraAttempt(s.attemptId)
      onDone(`${s.fullName} poate da testul de ${attemptsAllowed} ori (doar el/ea; restul clasei păstrează limita).`)
    } catch (e) {
      onError(errorMessage(e))
    } finally {
      acting.current = false
    }
  }

  function actionsFor(a: AssignmentSummary, s: AssignmentStudentStatus) {
    const items: RowMenuItem[] = [
      { label: s.ownDueAt ? 'Schimbă termenul lui/ei' : 'Termen doar pentru el/ea', onClick: () => setMovingFor({ assignment: a, student: s }) },
      s.excused
        ? { label: 'Anulează scutirea', onClick: () => void setOverride(a, s, s.ownDueAt, false, `${s.fullName} are din nou tema.`) }
        : { label: 'Scutește de temă', onClick: () => void setOverride(a, s, s.ownDueAt, true, `${s.fullName} e scutit(ă) de tema „${a.quizTitle}”.`) },
    ]
    // "+1 încercare" needs a test with a limit and a paper of this student's (whoever ran out of attempts has one).
    const limited = quizzes.find((q) => q.id === a.quizId)?.maxAttempts != null
    if (limited && s.attemptId !== null && (s.state === 'SUBMITTED' || s.state === 'GRADED')) {
      items.push({ label: '+1 încercare', onClick: () => void grantOne(s) })
    }
    if (s.ownDueAt && !s.excused) {
      items.push({ label: 'Înapoi la termenul clasei', onClick: () => void setOverride(a, s, null, false, `${s.fullName} are din nou termenul clasei.`) })
    }
    return items
  }

  return { actionsFor, movingFor, setMovingFor }
}
