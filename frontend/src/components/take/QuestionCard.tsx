import { InlineIcon } from '@/components/InlineIcon'
import type { ReactNode } from 'react'
import { Flag, Hourglass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ConfidenceTap } from '@/components/ConfidenceTap'
import { MathContent } from '@/components/MathContent'
import { MistakeNote } from '@/components/MistakeNote'
import { NumberAnswer } from '@/components/NumberAnswer'
import { OptionLetter } from '@/components/OptionLetter'
import { PartsView } from '@/components/PartsView'
import { QuestionImage } from '@/components/QuestionImage'
import { RevisionNote } from '@/components/RevisionNote'
import type { AnswerFeedback, Confidence, StudentItemDto } from '@/lib/api'
import { optionLetter } from '@/lib/format'
import { optionRadioClass, optionRowClass, optionStateClass, readingTextClass } from '@/lib/formClasses'
import { OptionVerdict, VerdictPanel } from '@/components/VerdictPanel'
import { VideoLink } from '@/components/VideoLink'
import { Solution } from '@/components/Solution'
import { headingId } from '@/lib/useQuestionNavigation'
import { cn } from '@/lib/utils'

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
  askConfidence,
  confidence,
  onRate,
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
  /** "Cât de bine o știi?" under a chosen grilă: a test with no timer only (V117). */
  askConfidence?: boolean
  confidence?: Confidence | null
  onRate?: (value: Confidence | null) => void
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
        <MathContent speakable large options={item.options.map((o) => o.text)}>{item.statement}</MathContent>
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
                className={cn(optionRowClass, 'cursor-pointer',
                  optionStateClass(isRight ? 'right' : isWrongPick ? 'wrong' : selected === option.id ? 'picked' : 'idle', !timeUp))}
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
                {(isRight || isWrongPick) && <OptionVerdict right={isRight} />}
              </label>
              )
            })}
            {askConfidence && selected !== undefined && (
              <ConfidenceTap value={confidence ?? null} onChange={(value) => onRate?.(value)} disabled={timeUp}
                note="Nu contează la notă." />
            )}
            {feedback && (
              <VerdictPanel
                testId="item-feedback"
                right={feedback.correct === true}
                title={feedback.correct
                  ? 'Corect!'
                  : `Greșit — răspunsul corect e ${optionLetter(
                      item.options.findIndex((o) => o.id === feedback.correctOptionId),
                    )}), marcat mai sus.`}
              >
                {feedback.mistake && <MistakeNote text={feedback.mistake} />}
                {feedback.solution && <Solution text={feedback.solution} />}
                <VideoLink videoId={feedback.videoId} />
                {feedback.enChapter?.ready && <RevisionNote chapter={feedback.enChapter} newTab />}
              </VerdictPanel>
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
              <VerdictPanel
                testId="item-feedback"
                right={feedback.correct === true}
                title={feedback.correct ? 'Corect!' : `Greșit — răspunsul corect e ${feedback.correctNumber}.`}
              >
                {feedback.solution && <Solution text={feedback.solution} />}
                <VideoLink videoId={feedback.videoId} />
                {feedback.enChapter?.ready && <RevisionNote chapter={feedback.enChapter} newTab />}
              </VerdictPanel>
            )}
          </div>
        ) : (
          photos
        )}

        {practice && item.hintCount > 0 && (
          <div data-testid="item-hints" className="space-y-2">
            {hints.map((text, i) => (
              // Only the newest hint is open; the ones before it fold to their title, one tap away.
              <details
                key={`${i}-${i === hints.length - 1}`}
                data-testid="hint"
                open={i === hints.length - 1}
                className="rounded-lg bg-warm-soft px-3 py-2 text-sm"
              >
                <summary className="cursor-pointer font-medium text-warm-foreground">
                  Indiciul {i + 1} din {item.hintCount}
                </summary>
                <MathContent>{text}</MathContent>
              </details>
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

/**
 * Where a grilă answer is: on its way, or waiting for the connection. Empty when the server has it, but its line stays:
 * leaving a box saves the answer in the middle of a tap, and a line appearing then moved the next question away from
 * under the finger (the tap on its "fx" was lost).
 */
function SyncLine({ status }: { status: 'saving' | 'queued' | undefined }) {
  return (
    <div className="min-h-4 text-xs" data-testid="item-sync">
      {status === 'saving' && <p className="text-muted-foreground">Se salvează…</p>}
      {status === 'queued' && (
        <p className="font-medium text-warning-foreground" data-testid="item-queued">
          <InlineIcon icon={Hourglass} />
          Încă netrimis — se trimite singur când revine internetul.
        </p>
      )}
    </div>
  )
}
