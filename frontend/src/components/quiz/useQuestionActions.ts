import {
  deleteQuizItem,
  duplicateQuizItem,
  moveQuizItem,
  recutQuestionFigure,
  restoreQuizItem,
  type QuizDetail,
  type QuizItemDto,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { undoToast } from '@/lib/undo'

/** What can be done to one question of the open test; a refusal goes to `onError`. */
export function useQuestionActions({ quizId, reload, onError, onRecut }: {
  quizId: number
  /** Asks the server for the test again. */
  reload: () => Promise<void>
  onError: (message: string | null) => void
  /** The figure was cut again, or could not be. */
  onRecut: () => void
}) {
  const client = useAppQueryClient()

  /** 3.6: no question asked - gone at once, with "Anulează" for 8 seconds (the server keeps it 10 minutes). */
  async function removeItem(item: QuizItemDto, number: string) {
    onError(null)
    client.setQueryData<QuizDetail>(queryKeys.quizzes.detail(quizId), (q) =>
      q && { ...q, items: q.items.filter((i) => i.id !== item.id) })
    try {
      await deleteQuizItem(item.id)
    } catch (e) {
      onError(errorMessage(e))
      await reload().catch(() => undefined)
      return
    }
    undoToast(`Întrebarea ${number} a fost ștearsă.`, async () => {
      await restoreQuizItem(item.id)
      await reload()
    }, `item-deleted-${item.id}`)
    await reload().catch(() => undefined)
  }

  async function moveItem(item: QuizItemDto, up: boolean) {
    onError(null)
    try {
      await moveQuizItem(item.id, up)
      await reload()
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  async function recutFigure(item: QuizItemDto, box: number[]) {
    onError(null)
    try {
      await recutQuestionFigure(item.id, box)
      await reload()
      onRecut()
    } catch (e) {
      onRecut()
      onError(errorMessage(e))
    }
  }

  async function duplicateItem(item: QuizItemDto) {
    onError(null)
    try {
      await duplicateQuizItem(item.id)
      await reload()
    } catch (e) {
      onError(errorMessage(e))
    }
  }

  return { removeItem, moveItem, duplicateItem, recutFigure }
}
