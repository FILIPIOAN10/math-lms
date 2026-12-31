import { useState } from 'react'
import { deleteQuizPhoto, uploadQuizPhoto, type AnswerFeedback } from '@/lib/api'
import { shrinkImage } from '@/lib/image'
import { checkPhoto, type PhotoProblem } from '@/lib/photoCheck'
import { track } from '@/lib/usage'

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // matches spring.servlet.multipart.max-file-size

/** What the page does around a photo: the busy spinner, the line under the question, a practice verdict, an error. */
export interface PhotoCallbacks {
  setBusy: (itemId: number, busy: boolean) => void
  setError: (itemId: number, message: string | undefined) => void
  setFeedback: (itemId: number, feedback: AnswerFeedback | undefined) => void
  /** The message for a failed upload or removal; also where the page notices a lost session or the end of the time. */
  failed: (e: unknown, uploading: boolean) => string
}

/**
 * The pages photographed for the open questions of one attempt (photo ids per question, oldest first): shrunk on the
 * device, sent one at a time, and one taken off or photographed again while the attempt is still open. A photo that
 * looks unreadable is sent all the same - in a test nothing may get lost - and `problems` says what is wrong with it.
 */
export function useQuizPhotos(attemptId: number | null, on: PhotoCallbacks) {
  const [photos, setPhotos] = useState<Record<number, number[]>>({})
  /** What looks wrong with a photo, by its id. */
  const [problems, setProblems] = useState<Record<number, PhotoProblem>>({})

  /** The pages already sent for an open question (photo ids, oldest first). */
  const pagesOf = (itemId: number): number[] => photos[itemId] ?? []

  /** `replaces`: the page this photo was taken again for; `drawn`: made on the screen, so there is nothing to check. */
  async function upload(itemId: number, file: File, { replaces, drawn = false }: { replaces?: number; drawn?: boolean } = {}) {
    if (attemptId === null) return
    on.setError(itemId, undefined)
    on.setBusy(itemId, true)
    try {
      const toSend = await shrinkImage(file)
      if (toSend.size > MAX_UPLOAD_BYTES) {
        on.setError(itemId, 'Poza e prea mare (maxim 8 MB).')
        return
      }
      const result = await uploadQuizPhoto(attemptId, itemId, toSend, replaces)
      setPhotos((s) => ({ ...s, [itemId]: result.photoIds }))
      on.setFeedback(itemId, result.feedback ?? undefined)
      if (!drawn) {
        const newest = Math.max(...result.photoIds)
        void checkPhoto(toSend).then((problem) => {
          if (!problem) return
          track('PHOTO_REJECTED')
          setProblems((s) => ({ ...s, [newest]: problem }))
        })
      }
    } catch (e) {
      on.setError(itemId, on.failed(e, true))
    } finally {
      on.setBusy(itemId, false)
    }
  }

  /** S2: takes one page off an open answer (the attempt is still open, so it can change). */
  async function removePhoto(itemId: number, photoId: number) {
    if (attemptId === null) return
    on.setError(itemId, undefined)
    on.setBusy(itemId, true)
    try {
      const result = await deleteQuizPhoto(attemptId, itemId, photoId)
      setPhotos((s) => ({ ...s, [itemId]: result.photoIds }))
    } catch (e) {
      on.setError(itemId, on.failed(e, false))
    } finally {
      on.setBusy(itemId, false)
    }
  }

  /** The student looked at the photo and leaves it as it is. */
  function keepPhoto(photoId: number) {
    setProblems((s) => Object.fromEntries(Object.entries(s).filter(([id]) => Number(id) !== photoId)))
  }

  return { photos, setPhotos, pagesOf, problems, upload, removePhoto, keepPhoto }
}
