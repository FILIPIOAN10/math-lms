import { useEffect, useState } from 'react'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { useParams } from 'react-router-dom'
import { PaperSheetForm } from '@/components/PaperSheetForm'
import {
  openPaperAttempt,
  ownPhotoUrl,
  saveQuizAnswer,
  submitQuizAttempt,
  uploadQuizPhoto,
  type PaperAttempt,
} from '@/lib/api'
import { errorKind, errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * 7.3 `/p/:token/:letter`, where the QR code on a printed sheet lands: the student's paper attempt for that test, at
 * their variant — photograph the pages, tick the grile, hand it in. Signing in first brings them back here.
 */
export function PaperUploadPage() {
  const { token = '', letter = '' } = useParams()
  const [paper, setPaper] = useState<PaperAttempt | null>(null)
  const [error, setError] = useState<unknown>(null)
  usePageTitle('Lucrarea pe hârtie')

  useEffect(() => {
    let cancelled = false
    openPaperAttempt(token, letter.toUpperCase())
      .then((p) => !cancelled && setPaper(p))
      .catch((e) => !cancelled && setError(e ?? new Error()))
    return () => {
      cancelled = true
    }
  }, [token, letter])

  if (error) {
    return (
      <div className="mx-auto max-w-xl space-y-2 p-4">
        <h1 className="text-xl font-semibold">Lucrarea pe hârtie</h1>
        {/* „wrong code” only when the server says so; anything else is a failed load, with a way to retry */}
        {errorKind(error) === 'notFound'
          ? <p role="alert">Codul nu se potrivește cu un test al clasei tale.</p>
          : <ErrorState message={errorMessage(error)} error={error} />}
      </div>
    )
  }
  if (!paper) return <div className="mx-auto max-w-xl p-4"><LoadingCards cards={2} /></div>

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-semibold" data-testid="paper-title">
        {paper.quizTitle} · Varianta {paper.letter}
      </h1>
      <PaperSheetForm
        paper={paper}
        uploadPage={(file) => uploadQuizPhoto(paper.attemptId, paper.photoItemId!, file)}
        choose={(itemId, optionId) => saveQuizAnswer(paper.attemptId, itemId, optionId)}
        submit={() => submitQuizAttempt(paper.attemptId)}
        photoUrl={(id) => ownPhotoUrl(paper.attemptId, paper.photoItemId!, id)}
        onSubmitted={() => {
          toast({ message: 'Lucrarea a fost trimisă.', tone: 'success' })
          setPaper({ ...paper, status: 'SUBMITTED' })
        }}
      />
    </div>
  )
}
