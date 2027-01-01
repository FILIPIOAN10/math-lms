import { useEffect, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { MathContent } from '@/components/MathContent'
import { PhotoPages, type PhotoWriting } from '@/components/PhotoPages'
import { QuestionImage } from '@/components/QuestionImage'
import { VoiceNote } from '@/components/grading/VoiceNote'
import { ItemGradeForm } from '@/components/grading/ItemGradeForm'
import { LoadingCards } from '@/components/LoadingCards'
import {
  attemptPhotoUrl as attemptPhotoUrlDefault,
  finalizeGrading as finalizeGradingRequest,
  getAiProposals as getAiProposalsRequest,
  getAttemptForGrading as getAttemptForGradingRequest,
  gradeOpenItem as gradeOpenItemRequest,
  gradeOpenItemParts as gradeOpenItemPartsRequest,
  savePhotoInk as savePhotoInkRequest,
  requestAiProposal as requestAiProposalRequest,
  ApiError,
  type AdminAttemptDetail,
  type AiProposal,
  type AdminItemReview,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { PageRetryContext } from '@/lib/pageRetry'
import { roCount } from '@/lib/format'
import type { Stroke } from '@/lib/ink'
import { inkOf, withInk } from '@/lib/photoInk'
import { usePendingSaves } from '@/lib/usePendingSaves'
import { numberItems, parseSection } from '@/lib/sections'
import { cn } from '@/lib/utils'
import { EMPTY_BANK, type SnippetBank } from '@/lib/useCommentSnippets'
import { gradedItem, hasParts, partsPayload, type GradeValue } from '@/lib/grading'

interface Props {
  /** How often to look again while the AI still works on a proposal (the grading page's interval). */
  aiPollMs?: number
  quizTitle: string
  /** The quiz's papers waiting for a grade, in queue order. */
  attemptIds: number[]
  onExit: () => void
  /** Filled with this screen's own exit (it saves first), for a way out the page draws, like its breadcrumbs. */
  exitRef?: RefObject<(() => void) | null>
  /** The teacher's saved comments (loaded once by the grading page). */
  bank?: SnippetBank
  /** Injected in tests; default to the real API calls. */
  getAttemptForGrading?: typeof getAttemptForGradingRequest
  gradeOpenItem?: typeof gradeOpenItemRequest
  gradeOpenItemParts?: typeof gradeOpenItemPartsRequest
  savePhotoInk?: typeof savePhotoInkRequest
  finalizeGrading?: typeof finalizeGradingRequest
  attemptPhotoUrl?: typeof attemptPhotoUrlDefault
  /** The AI's proposals are on: each answer shows its proposal (asked for once per paper). */
  aiOn?: boolean
  getAiProposals?: typeof getAiProposalsRequest
  requestAiProposal?: typeof requestAiProposalRequest
}

/** Every paper fully scored (all open questions have points) can be finalised. */
const complete = (d: AdminAttemptDetail) => d.items.every((i) => i.type !== 'OPEN' || i.awardedPoints !== null)

/**
 * T4 "Corectează pe subiect": one open question across the whole stack of papers — the same barem, one photo after
 * another — which is the fastest way to grade consistently. Points and comments are saved per answer exactly as on the
 * one-paper screen; at the end the papers whose every open question has points can be finalised together.
 */
export function GradeByItem({
  quizTitle,
  attemptIds,
  onExit,
  exitRef,
  bank = EMPTY_BANK,
  getAttemptForGrading = getAttemptForGradingRequest,
  gradeOpenItem = gradeOpenItemRequest,
  gradeOpenItemParts = gradeOpenItemPartsRequest,
  savePhotoInk = savePhotoInkRequest,
  finalizeGrading = finalizeGradingRequest,
  attemptPhotoUrl = attemptPhotoUrlDefault,
  aiOn = false,
  getAiProposals = getAiProposalsRequest,
  requestAiProposal = requestAiProposalRequest,
  aiPollMs = 5000,
}: Props) {
  const [papers, setPapers] = useState<AdminAttemptDetail[] | null>(null)
  // The quiz's open questions with the number students saw (their place in the quiz), fixed at load: papers leave
  // the list as they are finalised, the questions stay.
  const [questions, setQuestions] = useState<{ item: AdminItemReview; number: string }[]>([])
  const [itemId, setItemId] = useState<number | null>(null)
  const [index, setIndex] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [finalized, setFinalized] = useState<number | null>(null)
  // The answer on screen, points and photos: send what it still holds before moving to another one or finalising.
  const { registerFlush, reportStatus, flushAll } = usePendingSaves()

  /** "Înapoi la lucrări": the answer on screen is saved first; if it cannot be, the teacher stays on it. */
  async function exit() {
    setError(null)
    if (await flushAll()) onExit()
    else setError('Punctajul sau ce ai scris pe poză nu s-a salvat. Verifică, apoi ieși.')
  }
  useEffect(() => {
    if (exitRef) exitRef.current = () => void exit()
  })

  useEffect(() => {
    let cancelled = false
    Promise.all(attemptIds.map((id) => getAttemptForGrading(id)))
      .then((list) => {
        if (cancelled) return
        setPapers(list)
        // "3", or "III.1" in a test with EN sections - the number the students saw.
        const open = numberItems(list[0]?.items ?? [])
          .map((n) => ({ item: n.item, number: n.label }))
          .filter((q) => q.item.type === 'OPEN')
        setQuestions(open)
        // Start on the first open question that still has an answer without points, at the first such paper.
        const missing = (p: AdminAttemptDetail, id: number) => p.items.find((x) => x.itemId === id)?.awardedPoints === null
        const start = (open.find((q) => list.some((p) => missing(p, q.item.itemId))) ?? open[0])?.item.itemId ?? null
        setItemId(start)
        setIndex(start === null ? 0 : Math.max(0, list.findIndex((p) => missing(p, start))))
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [attemptIds, getAttemptForGrading])

  // The AI's proposals by paper, then by question: loaded when a paper is shown, then again every aiPollMs while the
  // AI still works on one of its answers. A failed load says so and retries by itself (at most three times, never
  // after a refusal); "Reîncearcă" and a new request start it again through pollTick.
  const [proposals, setProposals] = useState<Record<number, Record<number, AiProposal>>>({})
  const shownPaper = papers ? papers[Math.min(index, papers.length - 1)]?.attemptId ?? null : null
  const [proposalError, setProposalError] = useState<string | null>(null)
  const [pollTick, setPollTick] = useState(0)
  useEffect(() => {
    setProposalError(null)
    if (!aiOn || shownPaper === null) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    async function load() {
      try {
        const list = await getAiProposals(shownPaper!)
        if (cancelled) return
        failures = 0
        setProposalError(null)
        setProposals((all) => ({ ...all, [shownPaper!]: Object.fromEntries(list.map((p) => [p.itemId, p])) }))
        if (list.some((p) => p.status === 'QUEUED' || p.status === 'RUNNING')) timer = setTimeout(() => void load(), aiPollMs)
      } catch (e) {
        if (cancelled) return
        setProposalError(`Propunerile AI nu s-au încărcat. ${errorMessage(e)}`)
        failures += 1
        const refused = e instanceof ApiError && e.status >= 400 && e.status < 500
        if (!refused && failures < 3) timer = setTimeout(() => void load(), aiPollMs)
      }
    }
    void load()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [aiOn, shownPaper, aiPollMs, pollTick, getAiProposals])

  if (error && !papers) return <ErrorState message={error} />
  if (!papers) return <LoadingCards cards={1} />

  if (questions.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Testul „{quizTitle}” nu are întrebări cu rezolvare de corectat.</p>
        <Button variant="outline" onClick={() => void exit()}>Înapoi la lucrări</Button>
      </div>
    )
  }

  const answerOf = (paper: AdminAttemptDetail, id: number) => paper.items.find((i) => i.itemId === id)!
  const gradedCount = (id: number) => papers.filter((p) => answerOf(p, id).awardedPoints !== null).length
  const current = questions.find((q) => q.item.itemId === itemId) ?? null
  const paper = papers[Math.min(index, papers.length - 1)]
  const ready = papers.filter(complete)

  /** Moves on only once the answer on screen is saved (a failed save stays on screen with its error). */
  const leaveCurrent = flushAll

  async function goTo(to: number) {
    if (await leaveCurrent()) setIndex(to)
  }

  async function chooseItem(id: number) {
    if (!(await leaveCurrent())) return
    setItemId(id)
    // Open the first paper still missing points for this question.
    const todo = papers!.findIndex((p) => answerOf(p, id).awardedPoints === null)
    setIndex(todo === -1 ? 0 : todo)
  }

  /** A grade the server accepted: shown without fetching the paper again. */
  function graded(attemptId: number, updated: AdminItemReview) {
    setPapers((prev) => prev!.map((p) => (p.attemptId !== attemptId ? p : {
      ...p,
      // The lines on the photos are saved on their own: these points may have left before the newest ones.
      items: p.items.map((i) => (i.itemId === updated.itemId ? { ...updated, photoInk: i.photoInk, teacherAudio: i.teacherAudio } : i)),
    })))
  }

  function written(attemptId: number, itemId: number, photoId: number, strokes: Stroke[]) {
    setPapers((prev) => prev!.map((p) => (p.attemptId !== attemptId ? p : {
      ...p, items: p.items.map((i) => (i.itemId === itemId ? withInk(i, photoId, strokes) : i)),
    })))
  }

  function spoken(attemptId: number, itemId: number, teacherAudio: boolean) {
    setPapers((prev) => prev!.map((p) => (p.attemptId !== attemptId ? p : {
      ...p, items: p.items.map((i) => (i.itemId === itemId ? { ...i, teacherAudio } : i)),
    })))
  }

  async function askToFinalize() {
    setError(null)
    if (await leaveCurrent()) setConfirming(true)
  }

  async function finalizeReady() {
    setConfirming(false)
    setFinalizing(true)
    setError(null)
    const finished: number[] = []
    try {
      for (const p of ready) {
        await finalizeGrading(p.attemptId)
        finished.push(p.attemptId)
      }
      setFinalized(finished.length)
    } catch (e) {
      setError(`S-au finalizat ${finished.length} din ${ready.length}. ${errorMessage(e)}`)
    } finally {
      // The ones that did go through leave the list either way: they are final, and are not finalised a second time.
      if (finished.length > 0) {
        setPapers((prev) => prev!.filter((p) => !finished.includes(p.attemptId)))
        setIndex(0)
      }
      setFinalizing(false)
    }
  }

  return (
    <div className="space-y-4">
      <nav aria-label="Întrebări" className="flex flex-wrap gap-2">
        {questions.map(({ item, number }) => (
          <Button
            key={item.itemId}
            size="sm"
            variant={item.itemId === itemId ? 'default' : 'outline'}
            aria-pressed={item.itemId === itemId}
            onClick={() => void chooseItem(item.itemId)}
          >
            Întrebarea {number} ({gradedCount(item.itemId)}/{papers.length})
          </Button>
        ))}
      </nav>

      {finalized !== null && (
        <p role="status" className="text-sm text-success-foreground">
          ✓ {roCount(finalized, 'lucrare finalizată', 'lucrări finalizate')}.
        </p>
      )}
      {aiOn && proposalError && (
        <PageRetryContext.Provider value={() => setPollTick((t) => t + 1)}>
          <ErrorState message={proposalError} kind="server" />
        </PageRetryContext.Provider>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {papers.length === 0 ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">Toate lucrările acestui test sunt notate. 🎉</p>
          <Button variant="outline" onClick={() => void exit()}>Înapoi la lucrări</Button>
        </div>
      ) : current && paper ? (
        <>
          <Card>
            <CardContent className="space-y-2 py-4">
              {current.item.section && (
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {parseSection(current.item.section).title}
                </p>
              )}
              <p className="text-sm font-medium">Întrebarea {current.number} · {current.item.points} p</p>
              <MathContent className="text-sm">{current.item.statement}</MathContent>
              <QuestionImage itemId={current.item.itemId} image={current.item.image} />
              {current.item.barem && (
                <div className="rounded-lg bg-muted p-3 text-sm">
                  <p className="mb-1 font-medium">Barem</p>
                  <MathContent>{current.item.barem}</MathContent>
                </div>
              )}
            </CardContent>
          </Card>

          <AnswerGrader
            key={`${paper.attemptId}-${current.item.itemId}`}
            paper={paper}
            answer={answerOf(paper, current.item.itemId)}
            position={index + 1}
            total={papers.length}
            photoUrl={(photoId) => attemptPhotoUrl(paper.attemptId, current.item.itemId, photoId)}
            bank={bank}
            registerFlush={(flush) => registerFlush('points', flush)}
            writing={(photoIds) => ({
              save: async (i, strokes) => {
                await savePhotoInk(paper.attemptId, current.item.itemId, photoIds[i], strokes)
                written(paper.attemptId, current.item.itemId, photoIds[i], strokes)
              },
              registerFlush: (i, flush) => registerFlush(`ink-${photoIds[i]}`, flush),
              onStatus: (i, status) => reportStatus(`ink-${photoIds[i]}`, status),
            })}
            voiceNote={(
              <VoiceNote
                attemptId={paper.attemptId}
                itemId={current.item.itemId}
                recorded={answerOf(paper, current.item.itemId).teacherAudio ?? false}
                onChange={(recorded) => spoken(paper.attemptId, current.item.itemId, recorded)}
                registerFlush={(flush) => registerFlush('voice', flush)}
                onStatus={(status) => reportStatus('voice', status)}
              />
            )}
            save={async (grade) => {
              const answer = answerOf(paper, current.item.itemId)
              const comment = grade.comment.trim() === '' ? null : grade.comment.trim()
              if (hasParts(answer)) {
                await gradeOpenItemParts(paper.attemptId, answer.itemId, partsPayload(answer, grade), comment)
              } else {
                await gradeOpenItem(paper.attemptId, answer.itemId, grade.points!, comment)
              }
              graded(paper.attemptId, gradedItem(answer, grade))
            }}
            aiOn={aiOn}
            aiProposal={proposals[paper.attemptId]?.[current.item.itemId] ?? null}
            onRequestAiProposal={() => {
              requestAiProposal(paper.attemptId, current.item.itemId)
                .then((queued) => {
                  setProposals((all) => ({
                    ...all, [paper.attemptId]: { ...all[paper.attemptId], [queued.itemId]: queued },
                  }))
                  setPollTick((t) => t + 1) // follow it until the AI is done
                })
                .catch((e) => setError(errorMessage(e)))
            }}
            onPrevious={index > 0 ? () => void goTo(index - 1) : undefined}
            onNext={index < papers.length - 1 ? () => void goTo(index + 1) : undefined}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" onClick={() => void exit()}>Înapoi la lucrări</Button>
            <Button onClick={() => void askToFinalize()} disabled={ready.length === 0 || finalizing} data-testid="finalize-ready">
              {finalizing ? 'Se finalizează...' : `Finalizează lucrările complete (${ready.length})`}
            </Button>
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={`Finalizezi ${roCount(ready.length, 'lucrare', 'lucrări')}?`}
        confirmLabel="Finalizează"
        onConfirm={() => void finalizeReady()}
        onCancel={() => setConfirming(false)}
      >
        Doar lucrările cu toate întrebările notate. Elevii le văd nota; o lucrare se poate redeschide din „Notate”.
      </ConfirmDialog>
    </div>
  )
}

/**
 * One student's answer to the chosen question: photo, points, comment. Each grade saves itself (see ItemGradeForm);
 * "Următoarea" (or Enter in a points box) moves on once it is saved.
 */
function AnswerGrader({
  paper,
  answer,
  position,
  total,
  photoUrl,
  writing,
  bank,
  save,
  registerFlush,
  onPrevious,
  onNext,
  aiOn,
  aiProposal,
  onRequestAiProposal,
  voiceNote,
}: {
  paper: AdminAttemptDetail
  answer: AdminItemReview
  position: number
  total: number
  /** The address of one page of this answer. */
  photoUrl: (photoId: number) => string
  /** „Scrie pe poză” on the pages of this answer. */
  writing: (photoIds: number[]) => PhotoWriting
  bank: SnippetBank
  save: (grade: GradeValue) => Promise<void>
  registerFlush: (flush: (() => Promise<boolean>) | null) => void
  onPrevious?: () => void
  onNext?: () => void
  aiOn: boolean
  aiProposal: AiProposal | null
  onRequestAiProposal: () => void
  voiceNote: ReactNode
}) {
  function submit(e: FormEvent) {
    e.preventDefault()
    onNext?.()
  }
  const hasPhotos = answer.photoIds.length > 0

  return (
    <Card data-testid="answer-grader">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">
            {paper.studentName} <span className="font-normal text-muted-foreground">· lucrarea {position} din {total}</span>
          </p>
        </div>

        {/* On a wide screen the photo stays in view beside the points, so no scrolling between looking and grading. */}
        <div data-testid="grade-split" className={cn('space-y-3', hasPhotos && 'lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)] lg:items-start lg:gap-6 lg:space-y-0')}>
          <div className={cn(hasPhotos && 'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto')}>
            {hasPhotos ? (
              <PhotoPages
                stacked
                urls={answer.photoIds.map(photoUrl)}
                alt={(page) => `Rezolvarea lui ${paper.studentName}, pagina ${page} din ${answer.photoIds.length}`}
                ink={inkOf(answer)}
                writing={writing(answer.photoIds)}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Elevul nu a trimis nicio poză.</p>
            )}
          </div>
          <form onSubmit={submit} noValidate className="min-w-0 space-y-2">
            <ItemGradeForm item={answer} save={save} bank={bank} autoFocus registerFlush={registerFlush}
                           aiOn={aiOn} aiProposal={aiProposal} onRequestAiProposal={onRequestAiProposal} voiceNote={voiceNote} />
            <p className="text-xs text-muted-foreground">
              Din tastatură: <kbd className="rounded border px-1 font-mono">0–9</kbd> dă punctajul și îl salvează.
            </p>
          </form>
        </div>

        <div className={cn('flex justify-between gap-2', !onPrevious && 'justify-end')}>
          {onPrevious && <Button size="sm" variant="ghost" onClick={onPrevious}>← Lucrarea anterioară</Button>}
          {onNext && <Button size="sm" onClick={onNext}>Următoarea lucrare →</Button>}
        </div>
      </CardContent>
    </Card>
  )
}
