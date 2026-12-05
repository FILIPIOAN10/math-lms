import { useEffect, useState } from 'react'
import { getMyAssignments, getQuizPreview, type QuizPreview } from '@/lib/api'
import { todoAssignments } from '@/lib/home'

/**
 * What the start screen of a test shows before anything is created: the test's facts, and for a test still to hand
 * in as homework its deadline. Both purely informative: the test still starts without them (a failure stays null).
 */
export function useQuizPreview(quizId: number, practice: boolean) {
  const [preview, setPreview] = useState<QuizPreview | null>(null)
  const [homeworkDue, setHomeworkDue] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getQuizPreview(quizId)
      .then((p) => !cancelled && setPreview(p))
      .catch(() => undefined)
    if (!practice) {
      getMyAssignments()
        .then((list) => !cancelled && setHomeworkDue(todoAssignments(list).find((a) => a.quizId === quizId)?.dueAt ?? null))
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [quizId, practice])

  return { preview, homeworkDue }
}
