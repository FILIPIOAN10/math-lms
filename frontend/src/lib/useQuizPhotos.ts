import { useState } from 'react'
import { deleteQuizPhoto, uploadQuizPhoto, type AnswerFeedback } from '@/lib/api'
import { shrinkImage } from '@/lib/image'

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
 * device, sent one at a time, and one taken off while the attempt is still open.
 */
export function useQuizPhotos(attemptId: number | null, on: PhotoCallbacks) {
  const [photos, setPhotos] = useState<Record<number, number[]>>({})

  /** The pages already sent for an open question (photo ids, oldest first). */
  const pagesOf = (itemId: number): number[] => photos[itemId] ?? []

  async function upload(itemId: number, file: File) {
    if (attemptId === null) return
    on.setError(itemId, undefined)
    on.setBusy(itemId, true)
    try {
      const toSend = await shrinkImage(file)
      if (toSend.size > MAX_UPLOAD_BYTES) {
        on.setError(itemId, 'Poza e prea mare (maxim 8 MB).')
        return
      }
      const result = await uploadQuizPhoto(attemptId, itemId, toSend)
      setPhotos((s) => ({ ...s, [itemId]: result.photoIds }))
      on.setFeedback(itemId, result.feedback ?? undefined)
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

  return { photos, setPhotos, pagesOf, upload, removePhoto }
}
