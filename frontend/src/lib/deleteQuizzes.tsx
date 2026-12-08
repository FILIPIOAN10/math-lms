import type { ConfirmOptions } from '@/components/useConfirm'
import { attemptsInProgress, deleteQuiz, handedInAttempts, setQuizPublished } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'

export interface QuizToDelete {
  id: number
  title: string
}

/**
 * Deletes several tests, asking as the server requires: once for all of them; once more, naming them, for tests
 * students are writing right now (they are unpublished first); and once more for tests students already handed in,
 * whose grades would go too. Returns what could not be deleted, one line per test. Used by Teste and by the similar
 * tests on a paper.
 */
export async function deleteQuizzesAsking(
  chosen: QuizToDelete[],
  confirm: (options: ConfirmOptions) => Promise<boolean>,
): Promise<{ asked: boolean; failures: string[] }> {
  if (chosen.length === 0) return { asked: false, failures: [] }
  const yes = await confirm({
    title: `Ștergi ${roCount(chosen.length, 'test', 'teste')}?`,
    body: (
      <>
        <ul className="mb-2 list-disc pl-5">{chosen.map((q) => <li key={q.id}>{q.title}</li>)}</ul>
        Se șterg și întrebările lor, și încercările începute de elevi dar nepredate. Dacă elevii au predat deja vreunul,
        te mai întreb o dată înainte să șterg și notele.
      </>
    ),
    confirmLabel: 'Șterge',
    destructive: true,
  })
  if (!yes) return { asked: false, failures: [] }
  const handedIn: { quiz: QuizToDelete; attempts: number }[] = []
  const beingWritten: { quiz: QuizToDelete; attempts: number }[] = []
  const failures: string[] = []
  const tryDelete = async (q: QuizToDelete) => {
    try {
      await deleteQuiz(q.id)
    } catch (e) {
      const graded = handedInAttempts(e)
      const open = attemptsInProgress(e)
      if (graded !== null) handedIn.push({ quiz: q, attempts: graded })
      else if (open !== null) beingWritten.push({ quiz: q, attempts: open })
      else failures.push(`${q.title}: ${errorMessage(e)}`)
    }
  }
  for (const q of chosen) await tryDelete(q)
  // Published tests students are writing right now: unpublished first, after their own question.
  if (beingWritten.length > 0) {
    const one = beingWritten.length === 1
    const unpublishFirst = await confirm({
      title: `Elevii lucrează acum la ${roCount(beingWritten.length, 'test', 'teste')}. ${one ? 'Îl depublic și îl șterg' : 'Le depublic și le șterg'}?`,
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">
            {beingWritten.map(({ quiz: q, attempts }) => <li key={q.id}>{q.title}: {roCount(attempts, 'încercare începută', 'încercări începute')}</li>)}
          </ul>
          Elevii care le lucrează acum nu le mai pot preda: încercările neterminate se șterg odată cu testul.
        </>
      ),
      confirmLabel: 'Depublică și șterge',
      destructive: true,
    })
    if (unpublishFirst) {
      for (const { quiz: q } of beingWritten) {
        try {
          await setQuizPublished(q.id, false)
        } catch (e) {
          failures.push(`${q.title}: ${errorMessage(e)}`)
          continue
        }
        await tryDelete(q)
      }
    }
  }
  if (handedIn.length > 0) {
    const withGrades = await confirm({
      title: 'Ștergi și testele predate, cu tot cu note?',
      body: (
        <>
          <ul className="mb-2 list-disc pl-5">
            {handedIn.map(({ quiz: q, attempts }) => <li key={q.id}>{q.title}: {roCount(attempts, 'încercare predată', 'încercări predate')}</li>)}
          </ul>
          Dacă continui, se șterg definitiv și răspunsurile, notele și pozele elevilor de la aceste teste. Nu se poate anula.
        </>
      ),
      confirmLabel: 'Șterge și notele',
      destructive: true,
    })
    if (withGrades) {
      for (const { quiz: q } of handedIn) {
        try {
          await deleteQuiz(q.id, true)
        } catch (e) {
          failures.push(`${q.title}: ${errorMessage(e)}`)
        }
      }
    }
  }
  return { asked: true, failures }
}
