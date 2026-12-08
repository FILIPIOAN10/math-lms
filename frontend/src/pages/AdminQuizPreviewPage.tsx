import { Page } from '@/components/Page'
import { Fragment } from 'react'
import { useParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { NumberAnswer } from '@/components/NumberAnswer'
import { OptionLetter } from '@/components/OptionLetter'
import { PageHeader } from '@/components/PageHeader'
import { PartsView } from '@/components/PartsView'
import { QuestionImage } from '@/components/QuestionImage'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { getQuiz, type QuizDetail } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { optionRadioClass, optionRowClass, readingTextClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'
import { numberItems } from '@/lib/sections'
import { usePageTitle } from '@/lib/usePageTitle'
import { useCached } from '@/lib/useCached'
import { StaleNote } from '@/components/StaleNote'

/**
 * "Vezi ca elev": the test the way a student reads it, numbered and grouped the same, with the right answers and the
 * barem left out. Only to look at: the choices are switched off and nothing starts an attempt.
 */
export function AdminQuizPreviewPage() {
  const { quizId } = useParams<{ quizId: string }>()
  const id = Number(quizId)
  // Shown at once on the way back to it, then refreshed: an edit made meanwhile shows a moment later (lib/useCached).
  const cached = useCached<QuizDetail>(`quiz-preview:${id}`, () => getQuiz(id))
  const quiz = cached.data
  const error = cached.error !== null && !quiz ? errorMessage(cached.error) : null
  usePageTitle(quiz ? `Vezi ca elev · ${quiz.title}` : 'Vezi ca elev')

  const total = quiz?.items.reduce((sum, item) => sum + item.points, 0) ?? 0

  return (
    <Page width="read">
      <PageHeader
        title={quiz?.title ?? 'Vezi ca elev'}
        description={quiz?.description ?? undefined}
        breadcrumbs={[
          { label: 'Teste', to: '/admin/quizzes' },
          { label: quiz?.title ?? 'Test', to: `/admin/quizzes/${id}` },
          { label: 'Vezi ca elev' },
        ]}
      />
      {error && <ErrorState message={error} />}
      {cached.stale && <StaleNote onRetry={() => void cached.reload()} />}
      {!quiz && !error && <LoadingCards />}
      {quiz && (
        <>
          <p data-testid="preview-note" className="rounded-lg border border-info/40 bg-info/10 p-3 text-sm">
            Așa vede elevul testul: {quiz.items.length} {quiz.items.length === 1 ? 'întrebare' : 'întrebări'}, {total} p.
            Răspunsurile corecte și baremul sunt ascunse, iar aici nu se salvează nimic.
          </p>
          {numberItems(quiz.items).map(({ item, label, local, heading }) => (
            <Fragment key={item.id}>
              {heading && <SectionHeadingView heading={heading} />}
              <Card data-testid="preview-item">
                <CardContent className={cn('space-y-3 py-4', readingTextClass)}>
                  <h2 className="text-sm font-medium">
                    {label.includes('.') ? `${local}. (${item.points} p)` : `Întrebarea ${label} · ${item.points} p`}
                  </h2>
                  <MathContent>{item.statement}</MathContent>
                  <QuestionImage itemId={item.id} image={item.image} />
                  <PartsView parts={(item.parts ?? []).map((p) => ({ label: p.label, statement: p.statement, points: p.points }))} />
                  {item.type === 'SINGLE_CHOICE' ? (
                    <div className="space-y-2">
                      {item.options.map((option, index) => (
                        <label key={option.id} className={cn(optionRowClass, 'border-border')}>
                          <input type="radio" name={`item-${item.id}`} className={optionRadioClass} disabled />
                          <OptionLetter index={index} />
                          <MathContent inline large>{option.text}</MathContent>
                        </label>
                      ))}
                    </div>
                  ) : item.type === 'NUMERIC' ? (
                    <NumberAnswer id={`preview-${item.id}`} label={`Răspunsul la întrebarea ${label}`} value="" disabled onChange={() => undefined} />
                  ) : (
                    <p className="text-sm text-muted-foreground" data-testid="preview-open-note">
                      Elevul rezolvă pe hârtie, apoi fotografiază rezolvarea și o încarcă aici.
                      {(item.parts ?? []).some((p) => p.finalAnswer) && (
                        <>
                          {' '}Tastează și rezultatul final la{' '}
                          {(item.parts ?? []).filter((p) => p.finalAnswer).map((p) => `${p.label})`).join(', ')}, fără
                          să vadă rezultatul din barem.
                        </>
                      )}
                    </p>
                  )}
                </CardContent>
              </Card>
            </Fragment>
          ))}
        </>
      )}
    </Page>
  )
}
