import type { ReactNode } from 'react'
import { Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { MathContent } from '@/components/MathContent'
import { MistakeNote } from '@/components/MistakeNote'
import { NumberAnswer } from '@/components/NumberAnswer'
import { OptionLetter } from '@/components/OptionLetter'
import { PartsView } from '@/components/PartsView'
import { QuestionImage } from '@/components/QuestionImage'
import { RevisionNote } from '@/components/RevisionNote'
import type { AnswerFeedback, StudentItemDto } from '@/lib/api'
import { optionLetter } from '@/lib/format'
import { optionRadioClass, optionRowClass, readingTextClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'

/** The id of a question's heading: the bar, the hand-in dialog and one-per-screen move the focus to it. */
export const headingId = (itemId: number) => `item-heading-${itemId}`

/**
 * One question of a test being taken: its number and points, "Revin la ea", the statement, and the answer - a grilă,
 * a number (in a practice with "Verifică"), or for an open problem the `photos` the page passes - then, in a practice,
 * the verdict, the solution and the hints. Only shows and reports: the page keeps the answers and sends them.
 */
export function QuestionCard({
  item,
  label,
  local,
  practice,
  timeUp,
  flagged,
  onToggleFlag,
  selected,
  onChoose,
  number,
  onTypeNumber,
  onCommitNumber,
  onCheckNumber,
  partResults,
  onTypePartResult,
  onCommitPartResults,
  feedback,
  hints,
  hintBusy,
  onAskHint,
  syncStatus,
  saving,
  error,
  photos,
}: {
  item: StudentItemDto
  /** Its number over the whole test ("3", "II.2"). */
  label: string
  /** Its number inside its section ("2" of "II.2"). */
  local: number
  practice: boolean
  timeUp: boolean
  flagged: boolean
  onToggleFlag: () => void
  selected: number | undefined
  onChoose: (optionId: number) => void
  number: string
  onTypeNumber: (value: string) => void
  onCommitNumber: () => void
  onCheckNumber: () => void
  partResults: Record<number, string>
  onTypePartResult: (partId: number, value: string) => void
  onCommitPartResults: () => void
  feedback: AnswerFeedback | undefined
  hints: string[]
  hintBusy: boolean
  onAskHint: (number: number) => void
  syncStatus: 'saving' | 'queued' | undefined
  saving: boolean
  error: string | undefined
  /** An open problem's photo pages (ResponsePhotos). */
  photos: ReactNode
}) {
  return (
    <Card className="scroll-mt-14" data-item-id={item.id}>
      <CardContent className={cn('space-y-3 py-4', readingTextClass)}>
        <div className="flex items-start justify-between gap-2">
          <h2 id={headingId(item.id)} tabIndex={-1} className="scroll-mt-14 text-sm font-medium outline-none">
            {label.includes('.') ? `${local}. (${item.points} p)` : `Întrebarea ${label} · ${item.points} p`}
          </h2>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={flagged}
            aria-label={`Revin la întrebarea ${label}`}
            data-testid={`flag-${item.id}`}
            onClick={onToggleFlag}
            className={cn('h-9 shrink-0 gap-1.5', flagged && 'border-warning bg-warning/15 text-warning-foreground')}
          >
            <Flag aria-hidden="true" className="size-3.5" fill={flagged ? 'currentColor' : 'none'} />
            {flagged ? 'Marcată' : 'Revin la ea'}
          </Button>
        </div>
        <MathContent speakable options={item.options.map((o) => o.text)}>{item.statement}</MathContent>
        <QuestionImage itemId={item.id} image={item.image} />
        <PartsView parts={item.parts ?? []} />
        {(item.parts ?? []).some((part) => part.asksResult) && (
          <div className="space-y-3" data-testid="part-results">
            <p className="text-sm text-muted-foreground">
              Pe lângă rezolvarea din poză, scrie aici rezultatul final. Punctele le primești pentru rezolvare.
            </p>
            {(item.parts ?? []).filter((part) => part.asksResult).map((part) => (
              <div key={part.id} className="flex flex-wrap items-start gap-2" data-testid="part-result">
                <label htmlFor={`part-result-${part.id}`} className="pt-1.5 text-sm font-semibold">
                  Rezultatul la {part.label})
                </label>
                <NumberAnswer
                  id={`part-result-${part.id}`}
                  testId="part-result-input"
                  label={`Rezultatul final la cerința ${part.label}), întrebarea ${label}`}
                  value={partResults[part.id] ?? ''}
                  disabled={timeUp}
                  hint="Doar numărul, fără unitate de măsură: 12, 0,5 sau 1/2."
                  warning="Nu pare un număr. Scrie doar numărul, fără litere sau unități."
                  onChange={(value) => onTypePartResult(part.id, value)}
                  onCommit={onCommitPartResults}
                />
              </div>
            ))}
          </div>
        )}

        {item.type === 'SINGLE_CHOICE' ? (
          <div className="space-y-2">
            {item.options.map((option, optionIndex) => {
              const fb = feedback
              const isRight = fb?.correctOptionId === option.id
              const isWrongPick = fb?.correct === false && selected === option.id
              return (
              <label
                key={option.id}
                className={`${optionRowClass} cursor-pointer ${
                  isRight
                    ? 'border-success bg-success/10'
                    : isWrongPick
                      ? 'border-destructive bg-destructive/10'
                      : selected === option.id
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:bg-muted'
                }`}
              >
                <input
                  type="radio"
                  name={`item-${item.id}`}
                  className={optionRadioClass}
                  checked={selected === option.id}
                  disabled={timeUp}
                  onChange={() => onChoose(option.id)}
                />
                <OptionLetter index={optionIndex} />
                <MathContent inline large>{option.text}</MathContent>
                {/* A sign as well as a colour: the verdict must not depend on telling green from red. */}
                {isRight && (
                  <span className="ml-auto font-semibold text-success-foreground">
                    <span aria-hidden="true">✓</span>
                    <span className="sr-only"> (răspunsul corect)</span>
                  </span>
                )}
                {isWrongPick && (
                  <span className="ml-auto font-semibold text-destructive">
                    <span aria-hidden="true">✗</span>
                    <span className="sr-only"> (alegerea ta, greșită)</span>
                  </span>
                )}
              </label>
              )
            })}
            {feedback && (
              <div data-testid="item-feedback" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                <p
                  className={`font-medium ${
                    feedback?.correct ? 'text-success-foreground' : 'text-destructive'
                  }`}
                >
                  {feedback?.correct
                    ? '✓ Corect!'
                    : `✗ Greșit — răspunsul corect e ${optionLetter(
                        item.options.findIndex((o) => o.id === feedback?.correctOptionId),
                      )}), marcat cu ✓.`}
                </p>
                {feedback?.mistake && <MistakeNote text={feedback!.mistake!} />}
                {feedback?.solution && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
                    <MathContent>{feedback!.solution!}</MathContent>
                  </div>
                )}
                {feedback?.enChapter?.ready && <RevisionNote chapter={feedback!.enChapter!} newTab />}
              </div>
            )}
          </div>
        ) : item.type === 'NUMERIC' ? (
          <div className="space-y-2">
            <NumberAnswer
              id={`item-number-${item.id}`}
              label={`Răspunsul la întrebarea ${label}`}
              value={number}
              disabled={timeUp}
              onChange={onTypeNumber}
              onCommit={practice ? undefined : onCommitNumber}
            >
              {practice && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="item-number-check"
                  disabled={number.trim() === ''}
                  onClick={onCheckNumber}
                >
                  Verifică
                </Button>
              )}
            </NumberAnswer>
            {feedback && (
              <div data-testid="item-feedback" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                <p className={`font-medium ${feedback?.correct ? 'text-success-foreground' : 'text-destructive'}`}>
                  {feedback?.correct ? '✓ Corect!' : `✗ Greșit — răspunsul corect e ${feedback?.correctNumber}.`}
                </p>
                {feedback?.solution && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
                    <MathContent>{feedback!.solution!}</MathContent>
                  </div>
                )}
                {feedback?.enChapter?.ready && <RevisionNote chapter={feedback!.enChapter!} newTab />}
              </div>
            )}
          </div>
        ) : (
          photos
        )}

        {practice && item.hintCount > 0 && (
          <div data-testid="item-hints" className="space-y-2">
            {hints.map((text, i) => (
              <div
                key={i}
                data-testid="hint"
                className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
              >
                <p className="text-xs font-medium text-warning-foreground">
                  Indiciul {i + 1} din {item.hintCount}
                </p>
                <MathContent>{text}</MathContent>
              </div>
            ))}
            {hints.length < item.hintCount && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="hint-button"
                disabled={hintBusy}
                onClick={() => onAskHint(hints.length + 1)}
              >
                {hints.length === 0 ? 'Vrei un indiciu?' : 'Încă un indiciu'} (
                {hints.length}/{item.hintCount})
              </Button>
            )}
          </div>
        )}

        {item.type !== 'OPEN' ? (
          <SyncLine status={syncStatus} />
        ) : (
          saving && <p className="text-xs text-muted-foreground">Se salvează...</p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}

/** Where a grilă answer is: on its way, or waiting for the connection. Nothing when the server has it. */
function SyncLine({ status }: { status: 'saving' | 'queued' | undefined }) {
  if (status === 'saving') return <p className="text-xs text-muted-foreground">Se salvează…</p>
  if (status === 'queued') {
    return (
      <p className="text-xs font-medium text-warning-foreground" data-testid="item-queued">
        ⏳ Încă netrimis — se trimite singur când revine internetul.
      </p>
    )
  }
  return null
}
