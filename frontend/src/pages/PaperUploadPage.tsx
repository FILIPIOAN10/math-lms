import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { LoadingCards } from '@/components/LoadingCards'
import { ErrorState } from '@/components/ErrorState'
import { Link, useParams } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PaperSheetForm } from '@/components/PaperSheetForm'
import { buttonVariants } from '@/components/ui/button'
import {
  deleteQuizPhoto,
  openPaperAttempt,
  ownPhotoUrl,
  saveQuizAnswer,
  submitQuizAttempt,
  uploadQuizPhoto,
  type PaperAttempt,
} from '@/lib/api'
import { errorKind, errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

const TITLE = 'Lucrarea pe hârtie'
const CRUMBS = [{ label: 'Teste', to: '/quizzes' }, { label: TITLE }]

/** The server said no for a reason of its own (400, 409): trying again changes nothing. */
const refused = (e: unknown) => [400, 409].includes((e as { status?: number } | null)?.status ?? 0)

const toTests = <Link to="/quizzes" className={buttonVariants()}>Testele mele</Link>

/**
 * 7.3 `/p/:token/:letter`, where the QR code on a printed sheet lands: the student's paper attempt for that test, at
 * their variant — photograph the pages, tick the grile, hand it in. Signing in first brings them back here.
 */
export function PaperUploadPage() {
  const { token = '', letter = '' } = useParams()
  const [paper, setPaper] = useState<PaperAttempt | null>(null)
  const [error, setError] = useState<unknown>(null)
  usePageTitle(TITLE)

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
      <Page width="read">
        <PageHeader title={TITLE} breadcrumbs={CRUMBS} />
        {/* „wrong code” and a refusal (the test is already open elsewhere) only when the server says so, each with the way
            on; anything else is a failed load, with a way to retry */}
        {errorKind(error) === 'notFound' ? (
          <div role="alert">
            <EmptyState title="Codul nu se potrivește cu un test al clasei tale."
                        body="Uită-te dacă foaia e a ta. Dacă da, spune-i profesorului." action={toTests} />
          </div>
        ) : refused(error) ? (
          <div role="alert">
            <EmptyState title="Foaia nu se poate deschide încă" body={errorMessage(error)} action={toTests} />
          </div>
        ) : <ErrorState message={errorMessage(error)} error={error} />}
      </Page>
    )
  }
  if (!paper) return <Page width="read"><LoadingCards cards={2} /></Page>
  const open = paper.status === 'IN_PROGRESS'

  return (
    <Page width="read">
      <div data-testid="paper-title">
        <PageHeader
          title={`${paper.quizTitle} · Varianta ${paper.letter}`}
          documentTitle={TITLE}
          breadcrumbs={CRUMBS}
          description={open && paper.uploadUntil ? `Poți trimite lucrarea până la ${formatDate(paper.uploadUntil)}.` : undefined}
        />
      </div>
      <PaperSheetForm
        paper={paper}
        uploadPage={(file) => uploadQuizPhoto(paper.attemptId, paper.photoItemId!, file)}
        removePage={(id) => deleteQuizPhoto(paper.attemptId, paper.photoItemId!, id)}
        choose={(itemId, optionId) => saveQuizAnswer(paper.attemptId, itemId, optionId)}
        submit={async () => {
          const { status } = await submitQuizAttempt(paper.attemptId)
          setPaper({ ...paper, status })
        }}
        photoUrl={(id) => ownPhotoUrl(paper.attemptId, paper.photoItemId!, id)}
        onSubmitted={() => toast({ message: 'Lucrarea a fost trimisă.', tone: 'success' })}
      />
      {!open && (
        <div className="flex flex-wrap gap-2">
          <Link to={`/quizzes/attempts/${paper.attemptId}/result`} className={buttonVariants()}>
            {paper.status === 'GRADED' ? 'Vezi rezultatul' : 'Vezi ce ai trimis'}
          </Link>
          <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>Testele mele</Link>
        </div>
      )}
    </Page>
  )
}
