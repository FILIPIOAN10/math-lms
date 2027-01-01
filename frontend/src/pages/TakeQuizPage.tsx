import { Fragment, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { rememberReturnTo } from '@/lib/returnTo'
import { PhotoViewer } from '@/components/PhotoViewer'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { parseOnly } from '@/lib/mistakes'
import { numberItems, parseSection } from '@/lib/sections'
import { clearFlags } from '@/lib/flags'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  ApiError,
  ownPhotoUrl,
  startQuizAttempt,
  submitQuizAttempt,
  MAX_PHOTOS,
  type AttemptMode,
  type StartedAttemptDto,
  type StudentItemDto,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFocusMode } from '@/lib/useFocusMode'
import { useQuizPhotos } from '@/lib/useQuizPhotos'
import { useItemTimer } from '@/lib/useItemTimer'
import { InkEditorDialog } from '@/components/ink/InkEditorDialog'
import { inkDraftKey, inkPageToFile } from '@/lib/inkDraft'
import { QuizIntro } from '@/components/take/QuizIntro'
import { ResponsePhotos } from '@/components/take/ResponsePhotos'
import { QuestionNav } from '@/components/take/QuestionNav'
import { QuestionCard } from '@/components/take/QuestionCard'
import { QuestionStatement } from '@/components/take/QuestionStatement'
import { TakeHeader, TopBanner } from '@/components/take/TakeHeader'
import { HandInDialog, LeaveDialogs, SessionLostDialog, UnsentDialog } from '@/components/take/TakeDialogs'
import { usePageTitle } from '@/lib/usePageTitle'
import { track } from '@/lib/usage'
import { useTestLeft } from '@/lib/useTestLeft'
import { useQuizAnswers } from '@/lib/useQuizAnswers'
import { useQuizPreview } from '@/lib/useQuizPreview'
import { useAttemptTimer } from '@/lib/useAttemptTimer'
import { headingId, useQuestionNavigation } from '@/lib/useQuestionNavigation'

/**
 * Taking one quiz. Nothing is created until the student presses "Începe" (the start call creates
 * the attempt, or resumes the one in progress). Before that the page shows what the student is walking into: the
 * title, how many items and points, the clock and, for homework, the deadline. Every answer is saved to the server
 * as soon as it is given, so a closed tab or a dead battery loses nothing — reopening resumes with the saved
 * answers restored.
 *
 * A timed quiz shows a countdown, but only as a display: the SERVER holds the deadline and rejects answers
 * after it (HTTP 409). When the countdown reaches zero — or the server says time is up — the page hands the
 * attempt in with whatever was saved in time.
 *
 * With {@code ?mode=practice} (only for quizzes the teacher opened for it) the same screen becomes a practice: no
 * clock, and each answer comes back from the server with its verdict, the right option and the barem. It is never
 * graded. The server alone decides what to reveal — a graded test returns no feedback at all.
 *
 * The bottom bar numbers every item (answered ones filled) and jumps to it; handing in goes through a dialog that
 * lists what is still unanswered and can take the student to the first such item.
 */
export function TakeQuizPage() {
  const { id } = useParams<{ id: string }>()
  const quizId = Number(id)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mode: AttemptMode = searchParams.get('mode') === 'practice' ? 'PRACTICE' : 'TEST'
  const practice = mode === 'PRACTICE'
  // S4 "Exersează greșelile": a practice may show just some questions (never a test, which is graded whole).
  const only = practice ? parseOnly(searchParams.get('only')) : null
  // 6.3 Simulare EN: time per question is counted, and handing in leads to the simulation's report.
  const simulation = !practice && searchParams.get('simulare') === '1'
  const resultPath = (attemptId: number) =>
    simulation ? `/simulare/${attemptId}/raport` : `/quizzes/attempts/${attemptId}/result`

  const [attempt, setAttempt] = useState<StartedAttemptDto | null>(null)
  const {
    selected, confidence, numbers, partResults, feedback, setFeedback, hints, hintBusy, saving, itemErrors, setItemBusy,
    setItemError, sync, restore, askHint, choose, rate, typeNumber, commitNumber, checkNumber, typePartResult,
    commitPartResults, commitTypedNumbers,
  } = useQuizAnswers({
    attempt,
    practice,
    onSendFailed: (e) => noteSessionLost(e),
    onRejected: (e) => {
      if (isTimeUpConflict(e)) void submitBecauseTimeIsUp() // the server says time is up
    },
  })
  const { preview, homeworkDue } = useQuizPreview(quizId, practice) // shown before start, so nothing is a surprise
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoSubmitted = useRef(false)
  // One hand-in at a time: the student's and the one when time is up must never both reach the server.
  const handInStarted = useRef(false)
  // Hand-in found answers that never reached the server: how many (the dialog asks what to do).
  const [unsent, setUnsent] = useState<number | null>(null)
  // "Salvează și ieși": the clock warning first (timed test), then - only if some grile are still waiting - how many.
  const [leaveStep, setLeaveStep] = useState<'clock' | null>(null)
  const [unsentOnLeave, setUnsentOnLeave] = useState<number | null>(null)
  const [leaving, setLeaving] = useState(false)
  usePageTitle(attempt?.quiz.title ?? preview?.title ?? (practice ? 'Exersare' : 'Test'))
  const jumpTarget = useRef<HTMLElement | null>(null) // where "Mergi la întrebarea N" sends focus once the dialog closes
  // The session ended mid-test (the server answered 401 even after a refresh): the answers wait on this device, a
  // dialog asks the student to sign in again and brings them back here. A ref too, for the hand-in already under way.
  const [sessionLost, setSessionLost] = useState(false)
  const sessionLostRef = useRef(false)
  /** Whether `e` says the session ended; the dialog opens the first time (the queue's retries do not reopen it) or on `show`. */
  function noteSessionLost(e: unknown, show = false): boolean {
    if (!(e instanceof ApiError && e.status === 401)) return false
    if (!sessionLostRef.current || show) setSessionLost(true)
    sessionLostRef.current = true
    return true
  }
  function signInAgain() {
    rememberReturnTo(window.location.pathname + window.location.search)
    // A fresh load: the app forgets the old session and shows the sign-in, which then comes back to this test.
    window.location.assign('/login')
  }

  // 3.4 Focus mode: while a graded test runs, leaving the tab is counted and closing it asks first (lib/useFocusMode).
  const testRunning = attempt !== null && !practice && attempt.status === 'IN_PROGRESS'
  const timesLeft = useFocusMode(testRunning ? attempt.attemptId : null)
  useTestLeft(testRunning ? attempt.attemptId : null, `/quizzes/${quizId}/take`, handInStarted)

  const { timeLeft, timeUp, tone, isTimeUpConflict, markReceived } = useAttemptTimer(attempt, () => void submitBecauseTimeIsUp())

  /** Hands in what was saved, without asking: time is up. Tried once; if it fails the manual button remains. */
  async function submitBecauseTimeIsUp() {
    if (!attempt || autoSubmitted.current || handInStarted.current) return
    autoSubmitted.current = true
    handInStarted.current = true
    setConfirming(false)
    setSubmitting(true)
    setError(null)
    try {
      commitTypedNumbers()
      await sync.flush(5000) // the server still takes answers for a few seconds after the clock (grace period)
      await flushItemTime()
      await submitQuizAttempt(attempt.attemptId)
      if (!practice) track('TEST_SUBMITTED')
      sync.clear()
      clearFlags(attempt.attemptId)
      navigate(resultPath(attempt.attemptId), { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        sync.clear()
      clearFlags(attempt.attemptId)
        // „Testul a fost deja predat.”: the server already handed it in when the time ran out — just show the result.
        navigate(resultPath(attempt.attemptId), { replace: true })
        return
      }
      handInStarted.current = false
      setError(`${errorMessage(e)} Apasă „Trimite lucrarea” ca să încerci din nou.`)
      setSubmitting(false)
    }
  }

  const { currentItem, onePerScreen, flagged, toggleFlag, navButtons, goToItem, switchOnePerScreen, swipeHandlers } =
    useQuestionNavigation(attempt)
  // 6.2 „Scrie pe ecran”: the question whose drawing editor is open.
  const [inkItem, setInkItem] = useState<number | null>(null)
  const flushItemTime = useItemTimer(simulation && testRunning ? attempt.attemptId : null,
    currentItem ?? attempt?.quiz.items[0]?.id ?? null)
  // The student's own photo pages, large on the same page (a new tab would leave the test behind).
  const [viewingOwn, setViewingOwn] = useState<{ itemId: number; index: number } | null>(null)

  // The photographed pages of the open questions (lib/useQuizPhotos).
  const { photos, setPhotos, pagesOf, problems, upload, removePhoto, keepPhoto } = useQuizPhotos(attempt?.attemptId ?? null, {
    setBusy: setItemBusy,
    setError: setItemError,
    setFeedback: (itemId, result) => setFeedback((s) => ({ ...s, [itemId]: result })),
    failed: (e, uploading) => {
      const lost = noteSessionLost(e, uploading)
      if (isTimeUpConflict(e)) void submitBecauseTimeIsUp()
      return lost && uploading
        ? 'Sesiunea a expirat: conectează-te din nou, apoi trimite poza încă o dată.'
        : errorMessage(e)
    },
  })

  function isAnswered(item: StudentItemDto): boolean {
    if (item.type === 'NUMERIC') return (numbers[item.id] ?? '').trim() !== ''
    return item.type === 'SINGLE_CHOICE' ? selected[item.id] !== undefined : (photos[item.id]?.length ?? 0) > 0
  }

  async function start() {
    setStarting(true)
    setError(null)
    try {
      let data: StartedAttemptDto
      try {
        data = await startQuizAttempt(quizId, mode)
      } catch (e) {
        // 409 = a parallel start (double click, second tab) created the attempt first (Q11) — resume it.
        if (e instanceof ApiError && e.status === 409) {
          data = await startQuizAttempt(quizId, mode)
        } else {
          throw e
        }
      }
      restore(data)
      setPhotos(Object.fromEntries(data.answers.filter((a) => a.photoIds.length > 0).map((a) => [a.itemId, a.photoIds])))
      markReceived()
      setAttempt(data)
      // A test opened again to go on with it was counted when it was started.
      if (data.mode === 'TEST' && data.answers.length === 0) track('TEST_STARTED')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setStarting(false)
    }
  }

  /**
   * "Salvează și ieși": every answer is already saved as it is given, so leaving only waits for the grile still on
   * their way. On a clock it first says the time keeps running; without internet it says what stays on this device
   * (the queue survives in this browser and is sent when the test is reopened here). Nothing is handed in.
   */
  function askToLeave() {
    if (timeLeft !== null) setLeaveStep('clock')
    else void leave()
  }

  async function leave() {
    if (!attempt) return
    setLeaveStep(null)
    setUnsentOnLeave(null)
    setLeaving(true)
    commitTypedNumbers()
    if (!(await sync.flush(5000))) {
      setUnsentOnLeave(Math.max(1, sync.pendingCount + sync.rejectedCount))
      setLeaving(false)
      return
    }
    backToList()
  }

  function backToList() {
    // The list says the work was saved and where to continue it - and, on a clock, that the clock does not wait.
    navigate('/quizzes', {
      state: { savedQuizTitle: attempt?.quiz.title, savedAttemptId: attempt?.attemptId, savedTimed: timeLeft !== null },
    })
  }

  /** Hand-in: first every answer still waiting goes to the server; if some cannot, the student decides. */
  async function submit() {
    if (!attempt) return
    // A photo still on its way would be left out of the paper; the clock running out still hands it in as it is.
    if (Object.values(saving).some(Boolean)) {
      setError('Așteaptă să se încarce poza, apoi trimite lucrarea.')
      return
    }
    jumpTarget.current = null
    setConfirming(false)
    setUnsent(null)
    setSubmitting(true)
    setError(null)
    commitTypedNumbers()
    if (!(await sync.flush(10_000))) {
      // Not the connection but the session: its own dialog already asks to sign in again.
      if (sessionLostRef.current) setSessionLost(true)
      else setUnsent(Math.max(1, sync.pendingCount + sync.rejectedCount))
      setSubmitting(false)
      return
    }
    await handIn()
  }

  async function handIn() {
    if (!attempt || handInStarted.current) return
    handInStarted.current = true
    setUnsent(null)
    setSubmitting(true)
    try {
      await flushItemTime()
      await submitQuizAttempt(attempt.attemptId)
      if (!practice) track('TEST_SUBMITTED')
      sync.clear()
      clearFlags(attempt.attemptId)
      navigate(resultPath(attempt.attemptId), { replace: true })
    } catch (e) {
      handInStarted.current = false
      if (!noteSessionLost(e, true)) setError(errorMessage(e))
      setSubmitting(false)
    }
  }

  // ----- Before start -----
  if (!attempt) {
    return (
      <QuizIntro practice={practice} preview={preview} homeworkDue={homeworkDue} error={error} starting={starting} onStart={start} />
    )
  }

  // ----- Taking the quiz -----
  // Numbered over the whole quiz, so a filtered practice keeps the numbers of the test ("I.3"), headings re-shown
  // above the first visible question of each section.
  const numberedAll = numberItems(attempt.quiz.items)
  const inkQuestion = numberedAll.find((n) => n.item.id === inkItem)
  const focused = only ? numberedAll.filter((n) => only.has(n.item.id)) : []
  const filtered = focused.length > 0
  const numbered = filtered
    ? focused.map((n, i) => ({
        ...n,
        heading:
          n.item.section && (i === 0 || focused[i - 1].item.section !== n.item.section) ? parseSection(n.item.section) : null,
      }))
    : numberedAll
  const items = numbered.map((n) => n.item)
  const uploading = Object.values(saving).some(Boolean)
  const sending = uploading || items.some((item) => sync.statusOf(item.id) === 'saving')
  // One question on screen: the one moved to, the first one to start with.
  const shownIndex = Math.max(0, numbered.findIndex((n) => n.item.id === currentItem))
  const shown = onePerScreen
    ? numbered.slice(shownIndex, shownIndex + 1).map((n) => ({ ...n, heading: n.item.section ? parseSection(n.item.section) : null }))
    : numbered
  function step(by: 1 | -1) {
    const target = numbered[shownIndex + by]
    if (target) goToItem(target.item.id)
  }

  return (
    <div className="min-h-screen paper-grid p-4 pb-40">
      <TopBanner timeLeft={timeLeft} timeUp={timeUp} tone={tone} practice={practice}
        status={{
          answered: items.filter(isAnswered).length, total: items.length, pendingCount: sync.pendingCount,
          online: sync.online, waiting: sync.waiting, sending,
        }} />
      <div className="mx-auto max-w-3xl space-y-4 pt-12">
        <TakeHeader
          title={attempt.quiz.title}
          description={attempt.quiz.description}
          practice={practice}
          onePerScreen={numbered.length > 1 ? onePerScreen : null}
          onSwitchOnePerScreen={() => switchOnePerScreen(numbered[0]?.item.id ?? null)}
          timesLeft={testRunning ? timesLeft : 0}
          focusTracked={attempt.focusTracked === true}
          practiceOnly={filtered ? { count: items.length, allHref: `/quizzes/${quizId}/take?mode=practice` } : null}
          storageFailed={sync.storageFailed}
          online={sync.online}
          waiting={sync.waiting}
          pendingCount={sync.pendingCount}
        />

        <div
          className="space-y-4"
          {...swipeHandlers(step)}
        >
        {shown.map(({ item, label, local, heading }) => (
          <Fragment key={item.id}>
          {heading && <SectionHeadingView heading={heading} />}
          <QuestionCard
            item={item}
            label={label}
            local={local}
            practice={practice}
            timeUp={timeUp || submitting}
            flagged={flagged.has(item.id)}
            onToggleFlag={() => toggleFlag(item.id)}
            selected={selected[item.id]}
            onChoose={(optionId) => choose(item.id, optionId)}
            // A test with no timer (most homework): a practice shows the verdict at the tap, a timer presses enough.
            askConfidence={!practice && !attempt.deadlineAt}
            confidence={confidence[item.id] ?? null}
            onRate={(value) => rate(item.id, value)}
            number={numbers[item.id] ?? ''}
            onTypeNumber={(value) => typeNumber(item.id, value)}
            onCommitNumber={() => commitNumber(item.id, numbers[item.id] ?? '')}
            onCheckNumber={() => checkNumber(item.id)}
            partResults={partResults[item.id] ?? {}}
            onTypePartResult={(partId, value) => typePartResult(item.id, partId, value)}
            onCommitPartResults={() => commitPartResults(item.id, partResults[item.id] ?? {})}
            feedback={feedback[item.id]}
            hints={hints[item.id] ?? []}
            hintBusy={Boolean(hintBusy[item.id])}
            onAskHint={(n) => askHint(item.id, n)}
            syncStatus={sync.statusOf(item.id)}
            saving={Boolean(saving[item.id])}
            error={itemErrors[item.id]}
            photos={item.type === 'OPEN' && (
                    <ResponsePhotos
                      attemptId={attempt.attemptId}
                      itemId={item.id}
                      label={label}
                      pages={pagesOf(item.id)}
                      problems={problems}
                      busy={Boolean(saving[item.id])}
                      timeUp={timeUp || submitting}
                      feedback={feedback[item.id]}
                      onUpload={(file) => upload(item.id, file)}
                      onRetake={(photoId, file) => upload(item.id, file, { replaces: photoId })}
                      onKeep={keepPhoto}
                      onRemove={(photoId) => removePhoto(item.id, photoId)}
                      onView={(index) => setViewingOwn({ itemId: item.id, index })}
                      onInk={() => setInkItem(item.id)}
                    />
            )}
          />
          </Fragment>
        ))}
        </div>

        {onePerScreen && (
          <div data-testid="one-per-screen-steps" className="flex items-center justify-between gap-2">
            <Button variant="outline" onClick={() => step(-1)} disabled={shownIndex === 0} className="h-11">
              <ChevronLeft aria-hidden="true" />
              Înapoi
            </Button>
            <span className="text-sm text-muted-foreground">
              {shownIndex + 1} din {numbered.length}
            </span>
            <Button onClick={() => step(1)} disabled={shownIndex >= numbered.length - 1} className="h-11">
              Înainte
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      <QuestionNav
        questions={numbered.map(({ item, label }) => ({ id: item.id, label, answered: isAnswered(item) }))}
        currentId={currentItem ?? numbered[0]?.item.id ?? null}
        flagged={flagged}
        statusOf={sync.statusOf}
        buttons={navButtons.current}
        onGo={goToItem}
        practice={practice}
        leaving={leaving}
        submitting={submitting}
        leaveDisabled={submitting || leaving || timeUp || uploading}
        uploading={uploading}
        onLeave={askToLeave}
        onSubmit={() => setConfirming(true)}
      />

      <HandInDialog
        open={confirming}
        practice={practice}
        timeUp={timeUp}
        questions={numbered.map(({ item, label }) => ({
          id: item.id, label, answered: isAnswered(item), flagged: flagged.has(item.id),
          unclear: pagesOf(item.id).some((photoId) => problems[photoId]),
        }))}
        maxAttempts={preview?.maxAttempts ?? null}
        attemptsUsed={preview?.attemptsUsed ?? 0}
        onConfirm={() => void submit()}
        onCancel={() => setConfirming(false)}
        onJump={(id) => {
          jumpTarget.current = document.getElementById(headingId(id))
          setConfirming(false)
          goToItem(id)
        }}
        finalFocus={() => jumpTarget.current ?? true}
      />
      <LeaveDialogs
        askClock={leaveStep === 'clock'}
        unsent={unsentOnLeave}
        timeLeft={timeLeft}
        onLeave={() => void leave()}
        onStay={() => {
          setLeaveStep(null)
          setUnsentOnLeave(null)
        }}
        onLeaveAnyway={backToList}
      />
      <UnsentDialog unsent={unsent} onHandIn={() => void handIn()} onCancel={() => setUnsent(null)} onWait={() => void submit()} />
      <SessionLostDialog open={sessionLost} timed={timeLeft !== null} onClose={() => setSessionLost(false)} onSignIn={signInAgain} />

      {attempt && (
        <PhotoViewer
          urls={viewingOwn ? pagesOf(viewingOwn.itemId).map((photoId) => ownPhotoUrl(attempt.attemptId, viewingOwn.itemId, photoId)) : []}
          alt={(n) => `Pagina ${n} a rezolvării`}
          title={(n, total) => `Rezolvarea ta, pagina ${n} din ${total}`}
          index={viewingOwn?.index ?? null}
          onIndexChange={(index) => setViewingOwn((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewingOwn(null)}
        />
      )}
      {inkItem !== null && (
        <InkEditorDialog
          open
          draftKey={inkDraftKey(attempt.attemptId, inkItem)}
          maxPages={Math.max(1, MAX_PHOTOS - pagesOf(inkItem).length)}
          statement={inkQuestion && <QuestionStatement item={inkQuestion.item} label={inkQuestion.label} />}
          onDone={async (pages) => {
            for (const [index, page] of pages.entries()) await upload(inkItem, await inkPageToFile(page, index), { drawn: true })
          }}
          onClose={() => setInkItem(null)}
        />
      )}
    </div>
  )
}
