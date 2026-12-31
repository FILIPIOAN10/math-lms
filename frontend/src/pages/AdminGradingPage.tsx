import { Page } from '@/components/Page'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { neighbourPaper } from '@/lib/gradingKeys'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ErrorState'
import { Card, CardContent } from '@/components/ui/card'
import { MathContent } from '@/components/MathContent'
import { QuestionImage } from '@/components/QuestionImage'
import { GradeByItem } from '@/components/GradeByItem'
import { FollowUpComparison } from '@/components/FollowUpComparison'
import { FollowUpTestDialog } from '@/components/FollowUpTestDialog'
import { AiAutoProposalsSwitch } from '@/components/grading/AiAutoProposalsSwitch'
import { useConfirm } from '@/components/useConfirm'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { numberItems } from '@/lib/sections'
import { itemTypeLabel } from '@/lib/numericAnswer'
import {
  createFollowUpTest,
  finalizeGrading,
  getAiImportSettings,
  getTutorSettings,
  getAttemptForGrading,
  getFollowUpComparison,
  getFollowUpProposal,
  grantExtraAttempt,
  GRADED_PAGE,
  listAttemptsForGrading,
  reopenGrading,
  type AdminAttemptDetail,
  type AdminAttemptSummary,
  type AdminItemReview,
  type TutorLessonLink,
  type QuizAttemptStatus,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import type { Stroke } from '@/lib/ink'
import { withInk } from '@/lib/photoInk'
import { PageRetryContext } from '@/lib/pageRetry'
import { NAV_COUNTS_CHANGED } from '@/lib/roles'
import { PageHeader } from '@/components/PageHeader'
import { useCommentSnippets } from '@/lib/useCommentSnippets'
import { cacheGeneration, readStored, writeStored } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

import { OverallComment } from '@/components/grading/OverallComment'

import { OpenItemGrader } from '@/components/grading/OpenItemGrader'
import { GradingKeysButton, GradingKeysDialog } from '@/components/grading/GradingKeysDialog'
import { AutoMarkedAnswer } from '@/components/grading/AutoMarkedAnswer'
import { FinishPaper } from '@/components/grading/FinishPaper'
import { GradingProgress } from '@/components/grading/GradingProgress'
import { GradingQueue } from '@/components/grading/GradingQueue'
import { PaperHeader } from '@/components/grading/PaperHeader'
import { useQueueFilters } from '@/components/grading/useQueueFilters'
import { useGradingShortcuts } from '@/lib/useGradingShortcuts'
import { usePendingSaves } from '@/lib/usePendingSaves'
import { useAiProposals } from '@/lib/useAiProposals'

/** How often the AI's proposals are asked for while some are still being made. */
const AI_POLL_MS = 5000

/**
 * Where the first page of one queue is kept between visits: the same entry the teacher's home and the menu's number
 * read (useGradingQueue), so a paper graded here leaves both at once.
 */
const queueCacheKey = queryKeys.grading.queue

/**
 * Teacher grading (Q10): the queue of submitted attempts, then one attempt at a time — with "Finalizează și treci la
 * următoarea" (T4) so a stack of papers is graded without going back to the list — or one question across all the
 * papers of a quiz ("Corectează pe întrebare").
 */
export function AdminGradingPage({ aiPollMs = AI_POLL_MS }: { aiPollMs?: number } = {}) {
  const [filter, setFilter] = useState<QuizAttemptStatus>('SUBMITTED')
  // The queue shows what it had at once on the way back to it, then refreshes (lib/queryClient readStored; first page only).
  const [attempts, setAttempts] = useState<AdminAttemptSummary[]>(() => readStored(queueCacheKey('SUBMITTED')) ?? [])
  const filters = useQueueFilters(attempts)
  const [detail, setDetail] = useState<AdminAttemptDetail | null>(null)
  const [granting, setGranting] = useState(false)
  const [granted, setGranted] = useState<string | null>(null) // "Ana mai poate da testul o dată." after "+1 încercare"
  // „Test asemănător”: the dialog open for this paper, and what was made from which paper (shown on that paper only).
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [followUpDone, setFollowUpDone] = useState<{ attemptId: number; text: string; quizId: number } | null>(null)
  const [loading, setLoading] = useState(() => readStored(queueCacheKey('SUBMITTED')) === undefined)
  const [finalizing, setFinalizing] = useState(false)
  // The paper finalised last: "Anulează" stays on screen while the teacher moves on, instead of a question per paper.
  const [undoable, setUndoable] = useState<{ attemptId: number; studentName: string } | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [byItem, setByItem] = useState<{ quizTitle: string; attemptIds: number[] } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Papers finalised since the page opened: with those still waiting, the "3 din 12 corectate" bar.
  const [sessionDone, setSessionDone] = useState(0)
  const [showKeys, setShowKeys] = useState(false)
  const bank = useCommentSnippets()
  const { registerFlush, reportStatus, flushAll, forget } = usePendingSaves()

  /** Leaving the open paper: what is still being typed goes to the server first; if it cannot, the paper stays open. */
  async function leave(then: () => void) {
    setError(null)
    if (await flushAll()) then()
    else setError('Unele punctaje sau comentarii nu s-au salvat. Verifică întrebările marcate, apoi ieși.')
  }

  /**
   * "Finalizează": first whatever is still being typed, then the grade itself. Taken at once, before the flush: a second
   * click or Enter while the last comment is saved would finalise the paper twice (the grade announced twice).
   */
  const finishing = useRef(false)
  async function finish(then: 'list' | 'next') {
    if (finishing.current) return
    finishing.current = true
    setFinalizing(true)
    setError(null)
    try {
      if (!(await flushAll())) {
        setError('Unele punctaje sau comentarii nu s-au salvat. Verifică întrebările marcate, apoi finalizează.')
        return
      }
      await finalize(then)
    } finally {
      finishing.current = false
      setFinalizing(false)
    }
  }

  /** A grade the server accepted: shown on the page without fetching the paper again. */
  const graded = useCallback((updated: AdminItemReview) => {
    // The lines on the photos and the recording are saved on their own (below): these points may have left before the newest ones.
    setDetail((d) => d && {
      ...d, items: d.items.map((i) => (i.itemId === updated.itemId ? { ...updated, photoInk: i.photoInk, teacherAudio: i.teacherAudio } : i)),
    })
  }, [])
  const spoken = useCallback((itemId: number, teacherAudio: boolean) => {
    setDetail((d) => d && { ...d, items: d.items.map((i) => (i.itemId === itemId ? { ...i, teacherAudio } : i)) })
  }, [])
  const written = useCallback((itemId: number, photoId: number, strokes: Stroke[]) => {
    setDetail((d) => d && { ...d, items: d.items.map((i) => (i.itemId === itemId ? withInk(i, photoId, strokes) : i)) })
  }, [])
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // `?attempt=12` opens that paper straight away (links from a student's page).
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedAttempt = Number(searchParams.get('attempt')) || null
  // A paper already on screen when the address catches up with it: not fetched a second time.
  const shownAlready = useRef<number | undefined>(undefined)
  const loadTurn = useRef(0)
  // "Corectură" in the breadcrumbs leaves the by-question grading through its own exit, which saves first.
  const exitByItem = useRef<(() => void) | null>(null)

  /** Whether "Mai vechi" may bring more graded papers (the last page came back full). */
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  async function reloadList(status: QuizAttemptStatus = filter): Promise<AdminAttemptSummary[]> {
    setLoading(true)
    const since = cacheGeneration()
    try {
      const list = await listAttemptsForGrading(status)
      writeStored(queueCacheKey(status), list, since)
      setAttempts(list)
      setMore(status === 'GRADED' && list.length === GRADED_PAGE)
      return list
    } catch (e) {
      setLoadError(errorMessage(e))
      return []
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const seen = readStored<AdminAttemptSummary[]>(queueCacheKey(filter))
    if (seen) {
      setAttempts(seen)
      setMore(filter === 'GRADED' && seen.length === GRADED_PAGE)
      setLoading(false)
    }
    const since = cacheGeneration()
    listAttemptsForGrading(filter)
      .then((list) => {
        writeStored(queueCacheKey(filter), list, since)
        if (cancelled) return
        setAttempts(list)
        setMore(filter === 'GRADED' && list.length === GRADED_PAGE)
      })
      .catch((e) => !cancelled && setLoadError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [filter])

  // The address says which paper is open, so Back returns to the queue and a refresh stays on the paper.
  useEffect(() => {
    if (shownAlready.current === linkedAttempt) {
      shownAlready.current = undefined
      return
    }
    if (linkedAttempt === null) {
      // Back in the browser cannot be stopped: the forms still on screen send what they hold on the way out.
      loadTurn.current++ // a paper still loading does not open itself over the list
      void flushAll().then((ok) => {
        if (!ok) setError('Ultimele punctaje de pe lucrarea închisă nu s-au salvat. Deschide-o din nou și verifică.')
      })
      setDetail(null)
    } else void loadPaper(linkedAttempt)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address names another paper
  }, [linkedAttempt])

  /** The next page of graded papers, below the last one shown. */
  async function loadOlder() {
    const last = attempts[attempts.length - 1]
    if (!last) return
    setLoadingMore(true)
    try {
      const page = await listAttemptsForGrading('GRADED', last.attemptId)
      setAttempts((prev) => [...prev, ...page])
      setMore(page.length === GRADED_PAGE)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoadingMore(false)
    }
  }

  /** Back to the queue. `replace`: the paper is finished with, so Back does not lead to it again. */
  function closeDetail(replace = false) {
    setSearchParams({}, { replace })
  }

  async function loadPaper(attemptId: number) {
    setError(null)
    setLoadError(null)
    setNotice(null)
    const turn = ++loadTurn.current
    try {
      const paper = await getAttemptForGrading(attemptId)
      if (turn !== loadTurn.current) return // the address moved on while this one was on its way
      forget() // the forms of the paper before are gone
      setDetail(paper)
    } catch (e) {
      setLoadError(errorMessage(e))
    }
  }

  /** Opens a paper from the list: the address changes, and the effect above loads it. */
  function open(attemptId: number) {
    setSearchParams({ attempt: String(attemptId) })
  }

  /** The next paper, or one taken back: loaded first, so the queue never flashes up and the buttons stay busy. */
  async function goToPaper(attemptId: number, replace = false) {
    await loadPaper(attemptId)
    if (attemptId === linkedAttempt) return
    shownAlready.current = attemptId
    setSearchParams({ attempt: String(attemptId) }, { replace })
  }

  async function finalize(then: 'list' | 'next') {
    if (!detail) return
    setFinalizing(true)
    setError(null)
    try {
      await finalizeGrading(detail.attemptId)
      setSessionDone((n) => n + 1)
      setUndoable({ attemptId: detail.attemptId, studentName: detail.studentName })
      window.dispatchEvent(new Event(NAV_COUNTS_CHANGED))
      const before = attempts.map((a) => a.attemptId)
      const remaining = filter === 'SUBMITTED' ? await reloadList() : await listAttemptsForGrading('SUBMITTED')
      // The paper after this one in the queue the teacher was looking at, else the first one still waiting.
      const after = before.slice(before.indexOf(detail.attemptId) + 1)
      const next = remaining.find((a) => after.includes(a.attemptId)) ?? remaining[0]
      if (then === 'next' && next) {
        await goToPaper(next.attemptId, true)
      } else {
        closeDetail(true)
        if (then === 'next') setNotice('Gata — nu mai e nicio lucrare de corectat. 🎉')
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setFinalizing(false)
    }
  }

  /** Takes a final grade back: the paper opens again to correct it, and waits in the queue until it is finalised. */
  async function reopen(attemptId: number) {
    setError(null)
    if (!(await flushAll())) {
      setError('Unele punctaje sau comentarii nu s-au salvat. Verifică întrebările marcate, apoi redeschide lucrarea.')
      return
    }
    try {
      await reopenGrading(attemptId)
      setSessionDone((n) => Math.max(0, n - 1))
      setUndoable(null)
      window.dispatchEvent(new Event(NAV_COUNTS_CHANGED))
      await reloadList()
      await goToPaper(attemptId)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  /** One more graded attempt for this student only (a dropped connection, a wrong photo): the class keeps its limit. */
  async function grantOne(paper: AdminAttemptDetail) {
    setGranting(true)
    setError(null)
    try {
      const { attemptsAllowed } = await grantExtraAttempt(paper.attemptId)
      setDetail((d) => d && d.attemptId === paper.attemptId ? { ...d, attemptsAllowed } : d)
      setGranted(`${paper.studentName} mai poate da testul o dată.`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setGranting(false)
    }
  }

  async function askToReopen(attemptId: number) {
    const yes = await confirm({
      title: 'Redeschizi lucrarea?',
      body: 'Nota dispare pentru elev până o finalizezi din nou, iar lucrarea revine la „De corectat”, cu punctajele de '
        + 'acum. Rămâne scris în Jurnal.',
      confirmLabel: 'Redeschide',
    })
    if (yes) await reopen(attemptId)
  }

  const allOpenGraded = detail?.items.every((i) => i.type !== 'OPEN' || i.awardedPoints !== null) ?? false
  const othersWaiting = detail ? attempts.filter((a) => a.status === 'SUBMITTED' && a.attemptId !== detail.attemptId).length : 0
  const waitingCount = attempts.filter((a) => a.status === 'SUBMITTED').length

  /** N / P: another paper of the list, after whatever is still being typed here has been saved. */
  async function moveTo(attemptId: number) {
    setError(null)
    if (!(await flushAll())) {
      setError('Unele punctaje sau comentarii nu s-au salvat. Verifică întrebările marcate, apoi mergi mai departe.')
      return
    }
    await goToPaper(attemptId)
  }
  useGradingShortcuts({
    active: detail !== null || byItem !== null,
    onHelp: () => setShowKeys(true),
    paper: byItem || !detail ? null : {
      open: detail.status === 'SUBMITTED' && !finalizing,
      allGraded: allOpenGraded,
      onFinish: () => void finish(othersWaiting > 0 ? 'next' : 'list'),
      onStep: (step) => {
        const to = neighbourPaper(filters.visible.map((a) => a.attemptId), detail.attemptId, step)
        if (to !== null) void moveTo(to)
      },
    },
  })
  // „De ce e greșit” from the paper: the same helpers as on Statistici, hidden where the server has them off.
  const [mistakeAiOn, setMistakeAiOn] = useState(false)
  const [tutorOn, setTutorOn] = useState(false)
  useEffect(() => {
    getAiImportSettings()
      .then((s) => setMistakeAiOn(s.enabled))
      .catch(() => undefined)
    getTutorSettings()
      .then((s) => setTutorOn(s.enabled))
      .catch(() => undefined)
  }, [])
  /** A saved explanation answers the students who asked: the paper shows it at once, with no one waiting. */
  function mistakeSaved(optionId: number, mistake: string, lesson: TutorLessonLink | null) {
    setDetail((d) => d && {
      ...d,
      items: d.items.map((i) => i.selectedOptionId !== optionId ? i : {
        ...i,
        mistake: mistake || null,
        mistakeLesson: mistake ? lesson : null,
        explanationRequests: mistake ? 0 : i.explanationRequests,
      }),
    })
    window.dispatchEvent(new Event(NAV_COUNTS_CHANGED))
  }
  /** A typical mistake set on an option from the paper (V118): the paper shows it at once. */
  function optionTagged(optionId: number, misconceptionId: number | null) {
    setDetail((d) => d && {
      ...d,
      items: d.items.map((i) => (i.selectedOptionId === optionId ? { ...i, misconceptionId } : i)),
    })
  }
  const paperId = detail?.attemptId ?? null
  // The test of the open paper (the detail itself does not name it; the list it was opened from does).
  const detailQuizId = attempts.find((a) => a.attemptId === paperId)?.quizId ?? null
  // The AI's proposals for the open paper, by question, only when the server has them switched on.
  const { aiOn, proposals, proposalError, askAi, refreshProposals, clearProposals } = useAiProposals(paperId, aiPollMs, setError)

  // Where the keyboard starts on a paper still to grade; fixed when the paper opens, not moved by each grade.
  const [firstUngraded, setFirstUngraded] = useState<number | null>(null)
  const [openedId, setOpenedId] = useState<number | null>(null)
  if (detail && detail.attemptId !== openedId) {
    setOpenedId(detail.attemptId)
    clearProposals() // the paper before's proposals are not this one's
    setFirstUngraded(
      detail.status === 'SUBMITTED' ? detail.items.find((i) => i.type === 'OPEN' && i.awardedPoints === null)?.itemId ?? null : null,
    )
  }

  return (
    <>
      <Page width={detail || byItem ? 'wide' : 'work'}>
        <PageHeader
          title={byItem ? `${byItem.quizTitle} — pe întrebare` : detail ? `${detail.studentName} — ${detail.quizTitle}` : 'Corectură'}
          description={byItem || detail ? undefined : 'Lucrările predate, cu întrebările care așteaptă nota ta.'}
          breadcrumbs={byItem ? [
            { label: 'Corectură', onClick: () => exitByItem.current?.() },
            { label: `${byItem.quizTitle} — pe întrebare` },
          ] : detail ? [
            { label: 'Corectură', onClick: () => void leave(() => closeDetail()) },
            { label: `${detail.studentName} — ${detail.quizTitle}` },
          ] : undefined}
        />

        {loadError && <ErrorState message={loadError} />}
        {aiOn && proposalError && (
          <PageRetryContext.Provider value={refreshProposals}>
            <ErrorState message={proposalError} kind="server" />
          </PageRetryContext.Provider>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {notice && !detail && !byItem && <p role="status" className="text-sm text-success-foreground">{notice}</p>}
        {undoable && !byItem && (
          <div
            role="status"
            data-testid="grade-undo"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success-foreground"
          >
            <span>✓ {undoable.studentName}: nota e finalizată, elevul o vede.</span>
            <Button size="sm" variant="outline" onClick={() => void reopen(undoable.attemptId)}>Anulează</Button>
          </div>
        )}

        {byItem ? (
          <>
          <div className="flex justify-end">
            <GradingKeysButton onClick={() => setShowKeys(true)} />
          </div>
          <GradeByItem
            bank={bank}
            aiOn={aiOn}
            aiPollMs={aiPollMs}
            quizTitle={byItem.quizTitle}
            attemptIds={byItem.attemptIds}
            exitRef={exitByItem}
            onExit={() => {
              setByItem(null)
              void reloadList()
            }}
          />
          </>
        ) : detail ? (
          /* ----- One attempt ----- */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {filter === 'SUBMITTED' && sessionDone + waitingCount > 0 && (
                <GradingProgress done={sessionDone} waiting={waitingCount} />
              )}
              <GradingKeysButton className="ml-auto" onClick={() => setShowKeys(true)} />
            </div>
            <PaperHeader
              paper={detail}
              aiOn={aiOn}
              granting={granting}
              granted={granted}
              onGrant={() => void grantOne(detail)}
              followUp={followUpDone?.attemptId === detail.attemptId ? followUpDone : null}
              onFollowUp={() => setFollowUpOpen(true)}
            />

            <FollowUpComparison
              key={followUpDone?.attemptId === detail.attemptId ? `made-${followUpDone.quizId}` : 'paper'}
              attemptId={detail.attemptId}
              load={getFollowUpComparison}
              onOpenPaper={open}
            />

            {aiOn && detailQuizId !== null && detail.status === 'SUBMITTED' && detail.items.some((i) => i.type === 'OPEN') && (
              <Card>
                <CardContent className="py-3">
                  <AiAutoProposalsSwitch
                    key={detailQuizId}
                    quizId={detailQuizId}
                    onQueued={refreshProposals}
                  />
                </CardContent>
              </Card>
            )}

            {numberItems(detail.items).map(({ item, local, heading }) => (
              <Fragment key={item.itemId}>
              {heading && <SectionHeadingView heading={heading} />}
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium">
                    {local}. {item.type === 'OPEN' ? 'Rezolvare' : itemTypeLabel(item.type)} · {item.points} p
                  </p>
                  <MathContent className="text-sm">{item.statement}</MathContent>
                  <QuestionImage itemId={item.itemId} image={item.image} />

                  {item.type !== 'OPEN' ? (
                    <AutoMarkedAnswer
                      item={item}
                      aiOn={mistakeAiOn}
                      tutorOn={tutorOn}
                      onSaved={(mistake, lesson) => mistakeSaved(item.selectedOptionId!, mistake, lesson)}
                      onTagged={(misconceptionId) => optionTagged(item.selectedOptionId!, misconceptionId)}
                    />
                  ) : (
                    <OpenItemGrader
                      key={`${detail.attemptId}-${item.itemId}`}
                      attempt={detail}
                      item={item}
                      bank={bank}
                      autoFocus={item.itemId === firstUngraded}
                      aiOn={aiOn}
                      aiProposal={proposals[item.itemId] ?? null}
                      onRequestAiProposal={() => void askAi(item.itemId)}
                      onGraded={graded}
                      registerFlush={(f) => registerFlush(`item-${item.itemId}`, f)}
                      onStatus={(st) => reportStatus(`item-${item.itemId}`, st)}
                      onWritten={(photoId, strokes) => written(item.itemId, photoId, strokes)}
                      registerInkFlush={(photoId, f) => registerFlush(`ink-${photoId}`, f)}
                      onInkStatus={(photoId, st) => reportStatus(`ink-${photoId}`, st)}
                      onSpoken={(recorded) => spoken(item.itemId, recorded)}
                      registerVoiceFlush={(f) => registerFlush(`voice-${item.itemId}`, f)}
                      onVoiceStatus={(st) => reportStatus(`voice-${item.itemId}`, st)}
                    />
                  )}
                </CardContent>
              </Card>
              </Fragment>
            ))}

            {followUpOpen && (
              <FollowUpTestDialog
                attemptId={detail.attemptId}
                studentName={detail.studentName}
                onClose={() => setFollowUpOpen(false)}
                onCreated={(text, quizId) => setFollowUpDone({ attemptId: detail.attemptId, text, quizId })}
                getFollowUpProposal={getFollowUpProposal}
                createFollowUpTest={createFollowUpTest}
              />
            )}

            <OverallComment
              key={detail.attemptId}
              attempt={detail}
              registerFlush={(f) => registerFlush('overall', f)}
              onStatus={(st) => reportStatus('overall', st)}
            />

            <FinishPaper
              paper={detail}
              allGraded={allOpenGraded}
              finalizing={finalizing}
              othersWaiting={othersWaiting}
              onFinish={(then) => void finish(then)}
              onReopen={() => void askToReopen(detail.attemptId)}
            />
          </div>
        ) : (
          /* ----- The queue ----- */
          <GradingQueue
            status={filter}
            onStatus={(status) => {
              setLoading(true)
              setError(null)
              setLoadError(null)
              setFilter(status)
            }}
            attempts={attempts}
            filters={filters}
            loading={loading}
            failed={loadError !== null}
            onByItem={setByItem}
            onOpen={open}
            older={filter === 'GRADED' && more ? { loading: loadingMore, onLoad: () => void loadOlder() } : null}
          />
        )}
      </Page>
      {confirmDialog}
      <GradingKeysDialog open={showKeys} onOpenChange={setShowKeys} byItem={byItem !== null} />
    </>
  )
}
