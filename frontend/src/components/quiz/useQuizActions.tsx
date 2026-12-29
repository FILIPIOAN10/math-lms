import type { ConfirmOptions } from '@/components/useConfirm'
import {
  copyQuiz,
  deleteQuiz,
  getQuizActivity,
  handedInAttempts,
  saveQuizAsTemplate,
  setQuizPublished,
  setQuizSharing,
  type QuizDetail,
  type QuizSummary,
} from '@/lib/api'
import { deleteQuizzesAsking } from '@/lib/deleteQuizzes'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { useSave } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'

/** What can be done to a whole test, from its row or from its own page; a refusal goes to `onError`. */
export function useQuizActions({ openQuizId, sharedIds, confirm, onError, onDeleted, reloadList, reloadQuiz, openBuilder }: {
  /** The test open in the builder, read again when it changes. */
  openQuizId: number | null
  sharedIds: ReadonlySet<number>
  confirm: (options: ConfirmOptions) => Promise<boolean>
  onError: (message: string | null) => void
  /** Several tests were just deleted. */
  onDeleted: () => void
  reloadList: () => Promise<unknown>
  reloadQuiz: (id: number) => Promise<void>
  openBuilder: (id: number) => void
}) {
  const client = useAppQueryClient()
  const sharing = useSave(({ id, shared }: { id: number; shared: boolean }) => setQuizSharing(id, shared))

  /** 7.5: only the author can share; anyone else gets the server's 404, shown as a plain sentence. */
  async function toggleSharing(q: { id: number; title: string }) {
    const shared = !sharedIds.has(q.id)
    onError(null)
    try {
      await sharing.mutateAsync({ id: q.id, shared })
      client.setQueryData<number[]>(queryKeys.quizzes.shared(), (ids = []) =>
        shared ? [...ids, q.id] : ids.filter((id) => id !== q.id))
      toast({ message: shared ? `„${q.title}” e partajat cu școala.` : `„${q.title}” nu mai e partajat.`, tone: 'success' })
    } catch (e) {
      const message = errorMessage(e)
      onError(/404|nu există/i.test(message) ? 'Doar autorul testului îl poate partaja cu școala.' : message)
    }
  }

  /** Asks first, with what it interrupts counted now; without the count the question is still asked. */
  async function unpublish(q: QuizSummary | QuizDetail) {
    onError(null)
    const activity = await getQuizActivity(q.id).catch(() => null)
    const yes = await confirm({
      title: `Depublici „${q.title}”?`,
      body: (
        <span className="block space-y-2">
          <span className="block">Elevii nu îl mai pot începe și nu îl mai văd în listă.</span>
          {activity !== null && activity.studentsWriting > 0 && (
            <span className="block font-medium">
              {roCount(activity.studentsWriting, 'elev lucrează', 'elevi lucrează')} acum la el: cine are pagina deschisă
              poate preda, dar cine iese nu mai poate reveni până îl publici din nou.
            </span>
          )}
          {activity !== null && activity.homeworkClasses > 0 && (
            <span className="block">Tema dată pe acest test dispare de la elevi până îl publici din nou.</span>
          )}
        </span>
      ),
      confirmLabel: 'Depublică',
      destructive: true,
    })
    if (!yes) return
    try {
      await setQuizPublished(q.id, false)
      await reloadList()
      if (openQuizId === q.id) await reloadQuiz(q.id)
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  /** Variant B of a test, or the editable version of one students already took (its own items are frozen). */
  async function duplicate(q: { id: number }) {
    onError(null)
    try {
      const copy = await copyQuiz(q.id)
      await reloadList()
      openBuilder(copy.id)
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  /** 4.1: a copy kept as a template; the test stays as it is. */
  async function keepAsTemplate(q: { id: number; title: string }) {
    onError(null)
    try {
      await saveQuizAsTemplate(q.id)
      toast({ message: `„${q.title}” e salvat ca șablon. Îl găsești la „Din șablon”.`, tone: 'success' })
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  async function removeQuiz(q: QuizSummary) {
    const yes = await confirm({
      title: `Ștergi testul „${q.title}”?`,
      body: 'Se șterg și întrebările lui, și încercările începute de elevi dar nepredate. Dacă elevii l-au predat deja, '
        + 'te mai întreb o dată înainte să șterg și notele; unul pe care îl lucrează acum se depublică întâi.',
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    onError(null)
    try {
      await deleteQuiz(q.id)
      await reloadList()
    } catch (e) {
      const handedIn = handedInAttempts(e)
      if (handedIn === null) {
        onError(errorMessage(e))
        return
      }
      await removeWithResults(q, handedIn)
    }
  }

  /**
   * Deletes the ticked tests after one question. Those students already handed in are kept back and named in a second,
   * explicit question, because their grades would go too.
   */
  async function removeSeveral(chosen: QuizSummary[]) {
    onError(null)
    const { asked, failures } = await deleteQuizzesAsking(chosen, confirm)
    if (!asked) return
    onDeleted()
    if (failures.length > 0) onError(failures.join(' · '))
    await reloadList()
  }

  /** The second, explicit question: the grades students already got on this test go too, for good. */
  async function removeWithResults(q: QuizSummary, handedIn: number) {
    const yes = await confirm({
      title: `Ștergi testul „${q.title}” cu tot cu note?`,
      body: `Elevii au predat deja ${roCount(handedIn, 'încercare', 'încercări')}. Dacă continui, se șterg definitiv `
        + 'și răspunsurile, notele și pozele lor de la acest test. Nu se poate anula.',
      confirmLabel: 'Șterge și notele',
      destructive: true,
    })
    if (!yes) return
    try {
      await deleteQuiz(q.id, true)
      await reloadList()
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  return { unpublish, duplicate, keepAsTemplate, toggleSharing, removeQuiz, removeSeveral }
}
