import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CommentBank } from '@/components/grading/CommentBank'
import { CommentPreview } from '@/components/grading/CommentPreview'
import { PointsPicker } from '@/components/grading/PointsPicker'
import { AiProposalPanel } from '@/components/grading/AiProposalPanel'
import { ResultCheckLine } from '@/components/ResultCheckLine'
import { MathContent } from '@/components/MathContent'
import type { AdminItemReview, AiProposal } from '@/lib/api'
import { parseBaremSteps, stepsTicked, sumOf } from '@/lib/baremSteps'
import { errorMessage } from '@/lib/errors'
import { gradeReady, hasParts, initialGrade, sameGrade, totalOf, type GradeValue } from '@/lib/grading'
import { useAutosave, type SaveStatus } from '@/lib/useAutosave'
import { EMPTY_BANK, type SnippetBank } from '@/lib/useCommentSnippets'

/** Same limit as the server (V20 columns). */
const MAX_COMMENT = 2000

/**
 * Points and comment for one open answer, saved by themselves: a points tap saves at once, the comment when the
 * teacher leaves the box. Nothing is final before "Finalizează" (students see nothing until then), so there is no
 * Save button to forget. The endpoint is a PUT of the whole grade, so sending it again is harmless.
 *
 * A problem with requirements a), b)... (EN Subiectul III) gets a row of points per requirement, each with its barem;
 * the answer's total appears once every requirement has points.
 *
 * `registerFlush` hands the page a way to send anything still pending (before finalising, before moving on);
 * `onStatus` tells it how this answer stands.
 *
 * With `aiOn`, the AI's proposal (`aiProposal`) shows above the points: each requirement's proposed points are outlined
 * (Enter takes them), "Acceptă propunerea AI" takes them all; nothing is saved before the teacher does one of these.
 *
 * A requirement whose final result the student typed right (V72, checked on the server with no AI) proposes its full
 * points the same way - unless the AI has a proposal for it, which has read the photo. A wrong or missing result
 * proposes nothing: the barem also pays for the method, and that is the teacher's to judge.
 */
export function ItemGradeForm({
  item,
  save,
  readOnly = false,
  bank = EMPTY_BANK,
  autoFocus = false,
  registerFlush,
  onStatus,
  aiOn = false,
  aiProposal = null,
  onRequestAiProposal,
  voiceNote,
}: {
  item: AdminItemReview
  save: (grade: GradeValue) => Promise<void>
  readOnly?: boolean
  bank?: SnippetBank
  autoFocus?: boolean
  registerFlush?: (flush: (() => Promise<boolean>) | null) => void
  onStatus?: (status: SaveStatus) => void
  aiOn?: boolean
  aiProposal?: AiProposal | null
  onRequestAiProposal?: () => void
  /** The spoken comment (VoiceNote), under the written one. */
  voiceNote?: ReactNode
}) {
  const commentId = useId()
  const autosave = useAutosave<GradeValue>(initialGrade(item), save, {
    equals: sameGrade,
    isReady: (g) => gradeReady(item, g),
  })
  const { value, setValue, status, flush } = autosave
  // The ticks the teacher chose, per requirement: a score alone cannot say which of two equal steps (2p, 1p, 2p) was ticked.
  const [chosen, setChosen] = useState<Record<number, boolean[]>>({})
  const parted = hasParts(item)
  const total = totalOf(item, value)

  // The page may pass new callbacks on every render; only the latest ones are called.
  const register = useRef(registerFlush)
  const report = useRef(onStatus)
  useLayoutEffect(() => {
    register.current = registerFlush
    report.current = onStatus
  })
  useEffect(() => {
    register.current?.(flush)
    return () => register.current?.(null)
  }, [flush])
  useEffect(() => {
    report.current?.(status)
  }, [status])

  const done = aiOn && aiProposal?.status === 'DONE' ? aiProposal : null
  const proposedFor = (partId: number) => done?.parts.find((p) => p.partId === partId) ?? null
  const hasBarem = Boolean(item.barem?.trim()) || (item.parts ?? []).some((p) => Boolean(p.barem?.trim()))

  /** "Acceptă propunerea AI": every requirement's proposed points (or the whole answer's), saved at once. */
  function acceptProposal() {
    if (!done) return
    if (parted) {
      const parts = { ...value.parts }
      for (const p of done.parts) parts[p.partId] = p.points
      setValue({ ...value, parts })
    } else {
      setValue({ ...value, points: done.points })
    }
    void flush()
  }

  /** No page was sent: nothing to read, so one tap gives 0 for all of it instead of one per requirement. */
  function giveZero() {
    if (parted) {
      setValue({ ...value, parts: Object.fromEntries((item.parts ?? []).map((p) => [p.id, 0])) })
    } else {
      setValue({ ...value, points: 0 })
    }
    void flush()
  }

  const statusLine = (
    <SaveLine status={status} error={autosave.error} awarded={item.awardedPoints} max={item.points} onRetry={() => void flush()} />
  )

  return (
    <div className="space-y-3">
      {aiOn && (
        <AiProposalPanel
          proposal={aiProposal}
          max={item.points}
          canRequest={item.photoIds.length > 0 && hasBarem}
          readOnly={readOnly}
          onRequest={() => onRequestAiProposal?.()}
          onAccept={acceptProposal}
        />
      )}
      {parted ? (
        <div className="space-y-3" data-testid="part-grades">
          {(item.parts ?? []).map((part, index) => (
            <div key={part.id} className="space-y-1" data-testid="part-grade">
              <div className="flex gap-2 text-sm">
                <span className="shrink-0 font-semibold">{part.label})</span>
                <MathContent className="min-w-0 flex-1">{part.statement}</MathContent>
              </div>
              {(() => {
                const steps = parseBaremSteps(part.barem, part.points)
                if (steps) {
                  const score = value.parts[part.id] ?? null
                  const mine = chosen[part.id]
                  // The teacher's own ticks while they still add up to the score (the points row or the AI may change it).
                  const ticked = mine && mine.length === steps.length && sumOf(steps, mine) === (score ?? 0)
                    ? mine
                    : stepsTicked(steps, score)
                  return (
                    <fieldset className="ml-5 space-y-1 rounded-md bg-muted p-2 text-xs" data-testid="barem-steps">
                      <legend className="font-medium">Barem {part.label}) — bifează pașii făcuți</legend>
                      {steps.map((step, i) => (
                        <label key={i} className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 shrink-0"
                            checked={ticked[i]}
                            disabled={readOnly}
                            aria-label={`Pasul ${i + 1} (${step.points} p) cerința ${part.label})`}
                            onChange={(e) => {
                              const next = ticked.map((t, j) => (j === i ? e.target.checked : t))
                              setChosen((c) => ({ ...c, [part.id]: next }))
                              setValue({ ...value, parts: { ...value.parts, [part.id]: sumOf(steps, next) } })
                              void flush()
                            }}
                          />
                          <span className="min-w-0 flex-1">
                            <MathContent inline>{step.text}</MathContent>{' '}
                            <span className="font-medium tabular-nums">({step.points} p)</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )
                }
                return part.barem ? (
                  <div className="ml-5 rounded-md bg-muted p-2 text-xs">
                    <span className="font-medium">Barem {part.label}): </span>
                    <MathContent inline>{part.barem}</MathContent>
                  </div>
                ) : null
              })()}
              <div className="ml-5">
                <PointsPicker
                  max={part.points}
                  value={value.parts[part.id] ?? null}
                  disabled={readOnly}
                  autoFocus={autoFocus && index === 0}
                  label={`Puncte cerința ${part.label})`}
                  testId={`grade-part-${part.label}`}
                  suggested={proposedFor(part.id)?.points ?? (part.resultCheck === 'RIGHT' ? part.points : null)}
                  suggestedBy={proposedFor(part.id) ? 'propus de AI' : 'rezultat final corect'}
                  onChange={(points, commit) => {
                    setValue({ ...value, parts: { ...value.parts, [part.id]: points } })
                    if (commit) void flush()
                  }}
                />
                <ResultCheckLine
                  audience="teacher"
                  check={part.resultCheck}
                  typed={part.typedResult}
                  expected={part.expectedResult}
                  className="mt-1 text-xs"
                />
                {proposedFor(part.id) && (
                  <p className="mt-1 text-xs text-foreground">
                    <span className="font-medium">AI: {proposedFor(part.id)!.points} p</span>
                    {proposedFor(part.id)!.reason && <> — <MathContent inline>{proposedFor(part.id)!.reason!}</MathContent></>}
                  </p>
                )}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-medium" data-testid="part-total">
              Total: {total === null ? '—' : total} / {item.points} p
            </span>
            {total === null && (
              <span className="text-muted-foreground">
                (lipsește punctajul la{' '}
                {(item.parts ?? []).filter((p) => (value.parts[p.id] ?? null) === null).map((p) => `${p.label})`).join(', ')})
              </span>
            )}
            {statusLine}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PointsPicker
            max={item.points}
            value={value.points}
            disabled={readOnly}
            autoFocus={autoFocus}
            suggested={done?.points ?? null}
            onChange={(points, commit) => {
              setValue({ ...value, points })
              if (commit) void flush()
            }}
          />
          {statusLine}
        </div>
      )}
      {!readOnly && item.photoIds.length === 0 && (
        <Button type="button" size="sm" variant="outline" onClick={giveZero} data-testid="grade-zero">
          0, fără rezolvare
        </Button>
      )}
      <div className="space-y-1">
        <label htmlFor={commentId} className="text-sm font-medium">Comentariu pentru elev (opțional)</label>
        <Textarea
          id={commentId}
          value={value.comment}
          maxLength={MAX_COMMENT}
          onChange={(e) => setValue({ ...value, comment: e.target.value })}
          onBlur={() => void flush()}
          disabled={readOnly}
          placeholder="Ex.: Raționament corect, dar ai uitat unitatea de măsură."
          className="min-h-16"
        />
        <CommentPreview text={value.comment} />
      </div>
      {!readOnly && (
        <CommentBank
          bank={bank}
          comment={value.comment}
          onInsert={(text) => {
            const comment = value.comment.trim() === '' ? text : `${value.comment.trimEnd()} ${text}`
            setValue({ ...value, comment })
            void flush()
          }}
        />
      )}
      {voiceNote}
    </div>
  )
}

function SaveLine({ status, error, awarded, max, onRetry }: {
  status: SaveStatus
  error: unknown
  awarded: number | null
  max: number
  onRetry: () => void
}) {
  return (
    <span role="status" className="text-sm" data-testid="grade-status">
      {status === 'saving' && <span className="text-muted-foreground">Se salvează…</span>}
      {status === 'saved' && <span className="text-success-foreground">Salvat ✓</span>}
      {status === 'idle' && awarded !== null && (
        <span className="text-success-foreground">✓ notat cu {awarded} p</span>
      )}
      {status === 'incomplete' && (
        <span className="text-warning-foreground">Alege punctajul (0–{max}) ca să se salveze.</span>
      )}
      {status === 'error' && (
        <span className="text-destructive">
          Nesalvat: {errorMessage(error)}{' '}
          <Button type="button" size="xs" variant="outline" onClick={onRetry}>Reîncearcă</Button>
        </span>
      )}
    </span>
  )
}
