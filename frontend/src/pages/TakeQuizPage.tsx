import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/ui/dialog'
import { rememberReturnTo } from '@/lib/returnTo'
import { OptionLetter } from '@/components/OptionLetter'
import { MathContent } from '@/components/MathContent'
import { MistakeNote } from '@/components/MistakeNote'
import { NumberAnswer } from '@/components/NumberAnswer'
import { QuestionImage } from '@/components/QuestionImage'
import { PhotoViewer } from '@/components/PhotoViewer'
import { RevisionNote } from '@/components/RevisionNote'
import { baremLessons } from '@/lib/enChapters'
import { SectionHeadingView } from '@/components/SectionHeadingView'
import { PartsView } from '@/components/PartsView'
import { parseOnly } from '@/lib/mistakes'
import { numberItems, parseSection } from '@/lib/sections'
import { clearFlags, loadFlags, saveFlags, toggled } from '@/lib/flags'
import { Check, ChevronLeft, ChevronRight, CloudOff, EyeOff, Flag, GalleryHorizontal, LoaderCircle, Maximize } from 'lucide-react'
import {
  ApiError,
  getMyAssignments,
  getQuizPreview,
  ownPhotoUrl,
  revealQuizHint,
  saveQuizAnswer,
  reportFocusLost,
  startQuizAttempt,
  submitQuizAttempt,
  uploadQuizPhoto,
  deleteQuizPhoto,
  MAX_PHOTOS,
  type AnswerFeedback,
  type AttemptMode,
  type QuizPreview,
  type StartedAttemptDto,
  type StudentItemDto,
} from '@/lib/api'
import { dueCountdown } from '@/lib/assignments'
import { attemptRule, RETAKE_BLOCK_TEXT } from '@/lib/attempts'
import { formatClock, formatTimeLeft, secondsLeft } from '@/lib/countdown'
import { errorMessage } from '@/lib/errors'
import { formatDate, formatMinutes, optionLetter, roCount } from '@/lib/format'
import { todoAssignments } from '@/lib/home'
import { shrinkImage } from '@/lib/image'
import { storedPending } from '@/lib/answerQueue'
import { useAnswerSync } from '@/lib/useAnswerSync'
import { readOnePerScreen, saveOnePerScreen, startsInSideScroller, swipeDirection } from '@/lib/onePerScreen'
import { toast } from '@/lib/toast'
import { useItemTimer } from '@/lib/useItemTimer'
import { InkEditorDialog } from '@/components/ink/InkEditorDialog'
import { inkDraftKey, inkPageToFile } from '@/lib/inkDraft'
import { cn } from '@/lib/utils'
import { usePageTitle } from '@/lib/usePageTitle'
import { optionRadioClass, optionRowClass, readingTextClass } from '@/lib/formClasses'

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // matches spring.servlet.multipart.max-file-size

type TimerTone = 'normal' | 'warning' | 'danger'

/** Calm, then amber in the last ten minutes (as on the home page's clock), then red in the last one. */
function timerTone(left: number): TimerTone {
  if (left <= 60) return 'danger'
  if (left <= 10 * 60) return 'warning'
  return 'normal'
}

const TIMER_CLASSES: Record<TimerTone, string> = {
  normal: 'bg-background',
  // Opaque: the bar sits over the questions as they scroll under it. Mixed in OKLab: in OKLCH the hue would travel
  // from amber toward white's 0° and the bar would turn pink.
  warning: 'bg-[color-mix(in_oklab,var(--warning)_25%,var(--background))] text-foreground',
  danger: 'bg-destructive text-white dark:text-neutral-950',
}

/**
 * Said once to a screen reader when the clock crosses into a new tone (a polite live region is only read when its text
 * changes, so the per-second countdown itself is never read out).
 */
const TIMER_ANNOUNCEMENTS: Record<TimerTone, string> = {
  normal: '',
  warning: 'Mai ai mai puțin de 10 minute.',
  danger: 'Mai ai mai puțin de un minut.',
}

const headingId = (itemId: number) => `item-heading-${itemId}`

/**
 * A button that opens the file picker - with `capture`, the phone's camera directly (S2). The input sits inside the
 * label (visually hidden but focusable), so the whole button is the click target and the keyboard focus ring.
 */
function PhotoPicker({
  testId,
  capture = false,
  primary,
  disabled,
  onPick,
  children,
}: {
  testId: string
  capture?: boolean
  primary: boolean
  disabled: boolean
  onPick: (file: File) => void
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        buttonVariants({ variant: primary ? 'default' : 'outline' }),
        'h-10 cursor-pointer px-4 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <input
        type="file"
        className="sr-only"
        data-testid={testId}
        accept="image/*"
        capture={capture ? 'environment' : undefined}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
          e.target.value = '' // lets the student pick the same file again after an error
        }}
      />
      {children}
    </label>
  )
}

/** How long a typed number waits after the last key before it goes to the server. */
const NUMBER_PAUSE_MS = 800

/** An open problem's typed results as the server keeps them: trimmed, and a blank box is no result. */
function typedPartResults(typed: Record<number, string>): Record<number, string> {
  return Object.fromEntries(Object.entries(typed).map(([id, v]) => [id, v.trim()] as const).filter(([, v]) => v !== ''))
}

/** One text per set of typed results, whatever order the boxes were filled in: to tell "already sent" from "changed". */
function partResultsKey(typed: Record<number, string>): string {
  return JSON.stringify(Object.entries(typedPartResults(typed)).sort(([a], [b]) => Number(a) - Number(b)))
}

/** "Ai început deja testul: ai răspuns la 2 din 4 întrebări." - what the start button will take the student back to. */
function resumeLine(practice: boolean, answered: number, itemCount: number): string {
  const what = practice ? 'exersarea' : 'testul'
  return answered === 0
    ? `Ai început deja ${what}, încă fără răspunsuri.`
    : `Ai început deja ${what}: ai răspuns la ${answered} din ${roCount(itemCount, 'întrebare', 'întrebări')}.`
}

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
  // S4 "Exersează doar ce ai greșit": a practice may show just some questions (never a test, which is graded whole).
  const only = practice ? parseOnly(searchParams.get('only')) : null
  // 6.3 Simulare EN: time per question is counted, and handing in leads to the simulation's report.
  const simulation = !practice && searchParams.get('simulare') === '1'
  const resultPath = (attemptId: number) =>
    simulation ? `/simulare/${attemptId}/raport` : `/quizzes/attempts/${attemptId}/result`

  const [attempt, setAttempt] = useState<StartedAttemptDto | null>(null)
  const [selected, setSelected] = useState<Record<number, number>>({})
  const [numbers, setNumbers] = useState<Record<number, string>>({}) // itemId -> the number typed
  // itemId -> part id -> the final result typed for that requirement of an open problem (V72)
  const [partResults, setPartResults] = useState<Record<number, Record<number, string>>>({})
  const [photos, setPhotos] = useState<Record<number, number[]>>({}) // itemId -> the pages sent (photo ids), oldest first
  const [feedback, setFeedback] = useState<Record<number, AnswerFeedback | undefined>>({}) // practice only
  const [hints, setHints] = useState<Record<number, string[]>>({}) // itemId -> hints revealed so far (practice only)
  const [hintBusy, setHintBusy] = useState<Record<number, boolean>>({})
  const [saving, setSaving] = useState<Record<number, boolean>>({})
  const [itemErrors, setItemErrors] = useState<Record<number, string | undefined>>({})
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<QuizPreview | null>(null) // shown before start, so nothing is a surprise
  const [homeworkDue, setHomeworkDue] = useState<string | null>(null)
  const [receivedAt, setReceivedAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const autoSubmitted = useRef(false)
  // The choice the server has for each grilă: where the radio goes back to if the server refuses a newer one.
  const confirmed = useRef<Record<number, number>>({})
  // The number last queued for each numeric question, and the pause that sends it once the student stops typing.
  const sentNumbers = useRef<Record<number, string>>({})
  const numberTimers = useRef(new Map<number, number>())
  // The same for an open problem's typed results: the set last queued (see partResultsKey), and its pause.
  const sentPartResults = useRef<Record<number, string>>({})
  const partResultTimers = useRef(new Map<number, number>())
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

  useEffect(() => {
    let cancelled = false
    // Both purely informative: the quiz still starts without them.
    getQuizPreview(quizId)
      .then((p) => !cancelled && setPreview(p))
      .catch(() => undefined)
    if (!practice) {
      getMyAssignments()
        .then((list) => !cancelled && setHomeworkDue(todoAssignments(list).find((a) => a.quizId === quizId)?.dueAt ?? null))
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [quizId, practice])

  // 3.4 Focus mode. While a graded test runs: closing or reloading the tab asks first (the answers are saved, but the
  // clock keeps running), and leaving it for another tab or app is counted - shown to the student as a plain fact,
  // and to the teacher only where they asked for it (an EN mock; the server ignores it otherwise). Never a penalty.
  const testRunning = attempt !== null && !practice && attempt.status === 'IN_PROGRESS'
  const [timesLeft, setTimesLeft] = useState(0)
  const runningAttempt = useRef<number | null>(null)
  runningAttempt.current = testRunning ? attempt.attemptId : null
  useEffect(() => {
    if (!testRunning) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need it set to show their own "Leave site?" question
    }
    const onVisibility = () => {
      const id = runningAttempt.current
      if (document.visibilityState !== 'hidden' || id === null) return
      setTimesLeft((n) => n + 1)
      reportFocusLost(id).catch(() => undefined) // a lost count is no reason to bother the student
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [testRunning])

  const deadlineAt = attempt?.deadlineAt ?? null
  useEffect(() => {
    if (!deadlineAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [deadlineAt])

  const timeLeft = attempt && attempt.deadlineAt
    ? secondsLeft(attempt.deadlineAt, attempt.serverNow, receivedAt, now)
    : null
  const timeUp = timeLeft === 0

  /**
   * A 409 on an answer means "time is up" only for a timed attempt whose countdown has run out. Any other conflict
   * (e.g. the same answer saved twice at once from two tabs) is shown on the item and the student keeps working.
   */
  function isTimeUpConflict(e: unknown): boolean {
    return e instanceof ApiError && e.status === 409 && attempt?.deadlineAt != null
      && secondsLeft(attempt.deadlineAt, attempt.serverNow, receivedAt, Date.now()) === 0
  }

  /** Hands in what was saved, without asking: time is up. Tried once; if it fails the manual button remains. */
  async function submitBecauseTimeIsUp() {
    if (!attempt || autoSubmitted.current) return
    autoSubmitted.current = true
    setConfirming(false)
    setSubmitting(true)
    setError(null)
    try {
      commitTypedNumbers()
      await sync.flush(5000) // the server still takes answers for a few seconds after the clock (grace period)
      await flushItemTime()
      await submitQuizAttempt(attempt.attemptId)
      sync.clear()
      clearFlags(attempt.attemptId)
      navigate(resultPath(attempt.attemptId), { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        sync.clear()
      clearFlags(attempt.attemptId)
        // "no longer in progress": the server already handed it in when the time ran out — just show the result.
        navigate(resultPath(attempt.attemptId), { replace: true })
        return
      }
      setError(`${errorMessage(e)} Apasă „Trimite lucrarea” ca să încerci din nou.`)
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (timeUp) void submitBecauseTimeIsUp()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp])

  // The question being read: the card crossing a band just above the middle of the screen. The bottom bar shows it
  // apart from "answered", so a student always knows where they are; null until the first scroll means the first one.
  // The last card(s) of a test can never scroll up into that band, so at the very bottom of the page the last one wins.
  const [currentItem, setCurrentItem] = useState<number | null>(null)
  // 6.2 „Scrie pe ecran”: the question whose drawing editor is open.
  const [inkItem, setInkItem] = useState<number | null>(null)
  const flushItemTime = useItemTimer(simulation && testRunning ? attempt.attemptId : null,
    currentItem ?? attempt?.quiz.items[0]?.id ?? null)
  // "O întrebare pe ecran" (lib/onePerScreen): only the current question is drawn, Înainte / Înapoi and a swipe move.
  const [onePerScreen, setOnePerScreen] = useState(readOnePerScreen)
  // The question whose heading takes the focus once it is drawn (after a move in one-per-screen, or a switch of mode).
  const focusAfterRender = useRef<number | null>(null)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  // "Revin la ea": the questions marked to come back to, kept per attempt on this device (lib/flags).
  const [flagged, setFlagged] = useState<Set<number>>(new Set())
  // The student's own photo pages, large on the same page (a new tab would leave the test behind).
  const [viewingOwn, setViewingOwn] = useState<{ itemId: number; index: number } | null>(null)
  const flagsAttempt = attempt?.attemptId ?? null
  useEffect(() => {
    setFlagged(flagsAttempt === null ? new Set() : loadFlags(flagsAttempt))
  }, [flagsAttempt])
  function toggleFlag(itemId: number) {
    if (flagsAttempt === null) return
    const next = toggled(flagged, itemId)
    setFlagged(next)
    saveFlags(flagsAttempt, next)
  }
  const navButtons = useRef(new Map<number, HTMLButtonElement>())
  useEffect(() => {
    // One question on screen: the current one is whichever was moved to, nothing to watch.
    if (!attempt || onePerScreen) return
    const lastCard = () => {
      const page = document.documentElement
      const atBottom = page.scrollHeight > window.innerHeight && window.innerHeight + window.scrollY >= page.scrollHeight - 4
      return atBottom ? [...document.querySelectorAll<HTMLElement>('[data-item-id]')].at(-1) : undefined
    }
    const onScroll = () => {
      const last = lastCard()
      if (last) setCurrentItem(Number(last.dataset.itemId))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(
      (entries) => {
        const seen = lastCard() ?? entries.filter((e) => e.isIntersecting).at(-1)?.target
        if (seen) setCurrentItem(Number((seen as HTMLElement).dataset.itemId))
      },
      { rootMargin: '-30% 0px -60% 0px' },
    )
    document.querySelectorAll('[data-item-id]').forEach((card) => observer?.observe(card))
    return () => {
      window.removeEventListener('scroll', onScroll)
      observer?.disconnect()
    }
  }, [attempt, onePerScreen])
  useEffect(() => {
    const target = focusAfterRender.current
    if (target === null) return
    focusAfterRender.current = null
    const heading = document.getElementById(headingId(target))
    heading?.scrollIntoView?.({ block: 'start' })
    heading?.focus({ preventScroll: true })
  }, [currentItem, onePerScreen])
  // The clock's warnings also as a toast, once per step (10 minutes, 1 minute): seen even while reading a long problem.
  // Screen readers already hear the timer's own live region, so the toast stays silent for them.
  const clockTone = timeLeft !== null && !timeUp ? timerTone(timeLeft) : null
  const lastClockTone = useRef<TimerTone | null>(null)
  useEffect(() => {
    if (clockTone === null) return
    if (clockTone !== 'normal' && clockTone !== lastClockTone.current) {
      toast({ message: TIMER_ANNOUNCEMENTS[clockTone], tone: clockTone === 'danger' ? 'danger' : 'warning', key: 'quiz-clock', announce: false })
    }
    lastClockTone.current = clockTone
  }, [clockTone])
  // A long test scrolls the bar sideways: keep the current question's button in it.
  useEffect(() => {
    if (currentItem !== null) navButtons.current.get(currentItem)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [currentItem])

  // Feature 2: grilă answers go through a queue kept in this browser, so a lost connection loses nothing.
  const sync = useAnswerSync({
    attemptId: attempt?.attemptId ?? null,
    send: async (answer, clientId) => {
      try {
        return await saveQuizAnswer(attempt!.attemptId, answer.itemId, answer.partValues ?? answer.value ?? answer.optionId!,
          { clientId, clientSeq: answer.seq })
      } catch (e) {
        noteSessionLost(e)
        throw e
      }
    },
    onSaved: (answer, result) => {
      if (answer.partValues) return // typed results bring no verdict: a practice keeps the barem its photo brought
      if (answer.optionId !== null) confirmed.current[answer.itemId] = answer.optionId
      setFeedback((s) => ({ ...s, [answer.itemId]: result ?? undefined })) // null in a graded test: nothing is revealed
    },
    onRejected: (answer, e) => {
      // A real refusal (not the connection): the radio goes back to what the server has. A typed number stays in its box.
      if (answer.optionId !== null) {
        const kept = confirmed.current[answer.itemId]
        setSelected((s) => {
          const next = { ...s }
          if (kept === undefined) delete next[answer.itemId]
          else next[answer.itemId] = kept
          return next
        })
      } else if (answer.partValues) {
        delete sentPartResults.current[answer.itemId] // what is in the boxes stays, and is sent again when changed
      } else {
        delete sentNumbers.current[answer.itemId]
      }
      setItemError(answer.itemId, errorMessage(e))
      if (isTimeUpConflict(e)) void submitBecauseTimeIsUp() // the server says time is up
    },
  })

  function setItemBusy(itemId: number, busy: boolean) {
    setSaving((s) => ({ ...s, [itemId]: busy }))
  }
  function setItemError(itemId: number, message: string | undefined) {
    setItemErrors((s) => ({ ...s, [itemId]: message }))
  }

  /** The pages already sent for an open question (photo ids, oldest first). */
  const pagesOf = (itemId: number): number[] => photos[itemId] ?? []

  function isAnswered(item: StudentItemDto): boolean {
    if (item.type === 'NUMERIC') return (numbers[item.id] ?? '').trim() !== ''
    return item.type === 'SINGLE_CHOICE' ? selected[item.id] !== undefined : (photos[item.id]?.length ?? 0) > 0
  }

  /** Scrolls an item into view and moves focus to its heading, so keyboard and screen-reader users land there too. */
  function goToItem(itemId: number) {
    if (onePerScreen) {
      focusAfterRender.current = itemId
      setCurrentItem(itemId)
      return
    }
    const heading = document.getElementById(headingId(itemId))
    if (!heading) return
    setCurrentItem(itemId)
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    heading.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    heading.focus({ preventScroll: true })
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
      const restoredChoices: Record<number, number> = {}
      const restoredNumbers: Record<number, string> = {}
      const restoredPartResults: Record<number, Record<number, string>> = {}
      const restoredPhotos: Record<number, number[]> = {}
      const restoredFeedback: Record<number, AnswerFeedback | undefined> = {}
      for (const answer of data.answers) {
        if (answer.selectedOptionId !== null) restoredChoices[answer.itemId] = answer.selectedOptionId
        if (answer.numericAnswer) restoredNumbers[answer.itemId] = answer.numericAnswer
        if (answer.partAnswers && Object.keys(answer.partAnswers).length > 0) {
          restoredPartResults[answer.itemId] = { ...answer.partAnswers }
        }
        if (answer.photoIds.length > 0) restoredPhotos[answer.itemId] = answer.photoIds
        if (answer.feedback) restoredFeedback[answer.itemId] = answer.feedback
      }
      confirmed.current = { ...restoredChoices }
      sentNumbers.current = { ...restoredNumbers }
      sentPartResults.current = Object.fromEntries(
        Object.entries(restoredPartResults).map(([itemId, typed]) => [itemId, partResultsKey(typed)]))
      // Answers this browser made but never got onto the server (a reload while offline): shown, and sent again.
      const waitingHere = storedPending(data.attemptId)
      for (const waiting of waitingHere) {
        if (waiting.partValues) restoredPartResults[waiting.itemId] = { ...waiting.partValues }
        else if (waiting.optionId !== null) restoredChoices[waiting.itemId] = waiting.optionId
        else restoredNumbers[waiting.itemId] = waiting.value ?? ''
      }
      setSelected(restoredChoices)
      setNumbers(restoredNumbers)
      setPartResults(restoredPartResults)
      setPhotos(restoredPhotos)
      setFeedback(restoredFeedback)
      setHints(Object.fromEntries(data.revealedHints.map((r) => [r.itemId, r.hints])))
      setReceivedAt(Date.now())
      setNow(Date.now())
      setAttempt(data)
      // Back after a reload or a closed tab: say plainly that nothing was lost, and that a timed test did not wait.
      if (data.answers.length > 0 || waitingHere.length > 0) {
        toast({
          message: `Am recuperat răspunsurile tale.${data.deadlineAt ? ' Timpul a continuat să curgă.' : ''}`,
          tone: 'success',
          key: 'quiz-restored',
        })
      }
      if (waitingHere.length > 0) {
        toast({
          message: waitingHere.length === 1
            ? '1 răspuns se va trimite când revine internetul.'
            : `${roCount(waitingHere.length, 'răspuns', 'răspunsuri')} se vor trimite când revine internetul.`,
          tone: 'warning',
          key: 'quiz-restored-pending',
        })
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setStarting(false)
    }
  }

  /** Asks the server for hint `number` of an item (practice only); it keeps the order and records the usage. */
  async function askHint(itemId: number, number: number) {
    if (!attempt) return
    setItemError(itemId, undefined)
    setHintBusy((s) => ({ ...s, [itemId]: true }))
    try {
      const hint = await revealQuizHint(attempt.attemptId, itemId, number)
      setHints((s) => {
        const next = [...(s[itemId] ?? [])]
        next[hint.number - 1] = hint.text
        return { ...s, [itemId]: next }
      })
    } catch (e) {
      setItemError(itemId, errorMessage(e))
    } finally {
      setHintBusy((s) => ({ ...s, [itemId]: false }))
    }
  }

  /** The choice shows at once and waits in the queue until the server has it (see useAnswerSync). */
  function choose(itemId: number, optionId: number) {
    if (!attempt) return
    setSelected((s) => ({ ...s, [itemId]: optionId }))
    setFeedback((s) => ({ ...s, [itemId]: undefined })) // a practice verdict was about the previous choice
    setItemError(itemId, undefined)
    sync.enqueue(itemId, optionId)
  }

  /** Sends the number in the box, unless it is what the server already has or has on its way. */
  function commitNumber(itemId: number, value: string) {
    window.clearTimeout(numberTimers.current.get(itemId))
    numberTimers.current.delete(itemId)
    if ((sentNumbers.current[itemId] ?? '') === value.trim()) return
    sentNumbers.current[itemId] = value.trim()
    sync.enqueue(itemId, value.trim())
  }

  /**
   * Sends an open problem's typed results - always all of them, so the server keeps exactly what the boxes show -
   * unless that is what it already has or has on its way.
   */
  function commitPartResults(itemId: number, typed: Record<number, string>) {
    window.clearTimeout(partResultTimers.current.get(itemId))
    partResultTimers.current.delete(itemId)
    const key = partResultsKey(typed)
    if ((sentPartResults.current[itemId] ?? partResultsKey({})) === key) return
    sentPartResults.current[itemId] = key
    sync.enqueue(itemId, typedPartResults(typed))
  }

  /** A typed result saves itself after a pause, in a practice too: nothing is marked from it, so half a number is harmless. */
  function typePartResult(itemId: number, partId: number, value: string) {
    const typed = { ...(partResults[itemId] ?? {}), [partId]: value }
    setPartResults((s) => ({ ...s, [itemId]: typed }))
    setItemError(itemId, undefined)
    window.clearTimeout(partResultTimers.current.get(itemId))
    partResultTimers.current.set(itemId, window.setTimeout(() => commitPartResults(itemId, typed), NUMBER_PAUSE_MS))
  }

  /** Before handing in or leaving: a number or a result still in its pause goes now. */
  function commitTypedNumbers() {
    for (const itemId of numberTimers.current.keys()) commitNumber(itemId, numbers[itemId] ?? '')
    for (const itemId of partResultTimers.current.keys()) commitPartResults(itemId, partResults[itemId] ?? {})
  }

  // Leaving the page during the pause: the number goes now, and nothing stays ticking behind a closed page.
  const commitOnLeave = useRef(commitTypedNumbers)
  useLayoutEffect(() => {
    commitOnLeave.current = commitTypedNumbers
  })
  useEffect(() => () => commitOnLeave.current(), [])

  /** In a test a number saves itself after a pause. In a practice only "Verifică" sends it: half a number must not be marked. */
  function typeNumber(itemId: number, value: string) {
    setNumbers((s) => ({ ...s, [itemId]: value }))
    setFeedback((s) => ({ ...s, [itemId]: undefined }))
    setItemError(itemId, undefined)
    if (practice) return
    window.clearTimeout(numberTimers.current.get(itemId))
    numberTimers.current.set(itemId, window.setTimeout(() => commitNumber(itemId, value), NUMBER_PAUSE_MS))
  }

  async function upload(itemId: number, file: File) {
    if (!attempt) return
    setItemError(itemId, undefined)
    setItemBusy(itemId, true)
    try {
      const toSend = await shrinkImage(file)
      if (toSend.size > MAX_UPLOAD_BYTES) {
        setItemError(itemId, 'Poza e prea mare (maxim 8 MB).')
        return
      }
      const result = await uploadQuizPhoto(attempt.attemptId, itemId, toSend)
      setPhotos((s) => ({ ...s, [itemId]: result.photoIds }))
      setFeedback((s) => ({ ...s, [itemId]: result.feedback ?? undefined }))
    } catch (e) {
      setItemError(itemId, noteSessionLost(e, true)
        ? 'Sesiunea a expirat: conectează-te din nou, apoi trimite poza încă o dată.'
        : errorMessage(e))
      if (isTimeUpConflict(e)) void submitBecauseTimeIsUp()
    } finally {
      setItemBusy(itemId, false)
    }
  }

  /** S2: takes one page off an open answer (the attempt is still open, so it can change). */
  async function removePhoto(itemId: number, photoId: number) {
    if (!attempt) return
    setItemError(itemId, undefined)
    setItemBusy(itemId, true)
    try {
      const result = await deleteQuizPhoto(attempt.attemptId, itemId, photoId)
      setPhotos((s) => ({ ...s, [itemId]: result.photoIds }))
    } catch (e) {
      setItemError(itemId, errorMessage(e))
      if (isTimeUpConflict(e)) void submitBecauseTimeIsUp()
    } finally {
      setItemBusy(itemId, false)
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
      setUnsentOnLeave(Math.max(1, sync.pendingCount))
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
    jumpTarget.current = null
    setConfirming(false)
    setUnsent(null)
    setSubmitting(true)
    setError(null)
    commitTypedNumbers()
    if (!(await sync.flush(10_000))) {
      // Not the connection but the session: its own dialog already asks to sign in again.
      if (sessionLostRef.current) setSessionLost(true)
      else setUnsent(Math.max(1, sync.pendingCount))
      setSubmitting(false)
      return
    }
    await handIn()
  }

  async function handIn() {
    if (!attempt) return
    setUnsent(null)
    setSubmitting(true)
    try {
      await flushItemTime()
      await submitQuizAttempt(attempt.attemptId)
      sync.clear()
      clearFlags(attempt.attemptId)
      navigate(resultPath(attempt.attemptId), { replace: true })
    } catch (e) {
      if (!noteSessionLost(e, true)) setError(errorMessage(e))
      setSubmitting(false)
    }
  }

  // ----- Before start -----
  if (!attempt) {
    const limitMinutes = preview?.timeLimitMinutes ?? null
    // A practice is never limited; a link to a test with no attempt left says so instead of offering to start.
    const blocked = !practice ? preview?.blockedBy ?? null : null
    // "Începe" resumes what the student left: say so, and that the clock of a timed test did not wait for them.
    const open = (practice ? preview?.openPractice : preview?.openTest) ?? null
    const openSecondsLeft = open?.deadlineAt ? secondsLeft(open.deadlineAt, open.serverNow, Date.now(), Date.now()) : null
    const photoItems = preview?.photoItemCount ?? 0
    // The minutes already include the student's extra time (CES): say it, so a 180 on a 120-minute simulation is no surprise.
    const extraTime = (preview?.extraTimePercent ?? 0) > 0
    return (
      <div className="min-h-screen bg-muted p-4">
        <div className="mx-auto max-w-xl space-y-4 pt-12">
          <Card>
            <CardContent className="space-y-4 py-6">
              <div className="space-y-1 text-center">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {practice ? 'Exersare' : 'Test'}
                </p>
                <h1 className="text-xl font-semibold">
                  {preview?.title ?? (practice ? 'Gata de exersat?' : 'Ești gata să începi?')}
                </h1>
                {preview?.description && <p className="text-sm text-muted-foreground">{preview.description}</p>}
              </div>
              {preview && (
                <p data-testid="quiz-facts" className="text-center text-sm font-medium">
                  {roCount(preview.itemCount, 'întrebare', 'întrebări')} · {roCount(preview.maxScore, 'punct', 'puncte')}
                  {!practice && ` · ${limitMinutes !== null ? `⏱ ${formatMinutes(limitMinutes)}` : 'Fără limită de timp'}`}
                </p>
              )}
              {/* What the student must know before the clock starts, most important first, in text that reads left to right. */}
              <div data-testid="quiz-notes" className="space-y-3 text-left">
                {blocked && <p data-testid="quiz-blocked" className="text-sm font-medium">{RETAKE_BLOCK_TEXT[blocked]}</p>}
                {open && preview && (
                  <p data-testid="quiz-resume" className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium">
                    {resumeLine(practice, open.answered, preview.itemCount)}
                  </p>
                )}
                {!practice && limitMinutes !== null && (
                  <p className="text-sm font-medium" data-testid="quiz-limit-note">
                    {openSecondsLeft !== null ? (
                      <>
                        ⏱ Cronometrul a pornit când ai început testul și nu se oprește dacă închizi pagina: mai ai{' '}
                        {formatTimeLeft(openSecondsLeft)}.
                      </>
                    ) : (
                      <>
                        ⏱ Testul are limită de timp: {formatMinutes(limitMinutes)}
                        {extraTime && ', cu timpul tău suplimentar'}. Cronometrul pornește când apeși „Începe
                        testul” și nu se oprește dacă închizi pagina.
                      </>
                    )}
                  </p>
                )}
                {photoItems > 0 && (
                  <p className="text-sm font-medium" data-testid="quiz-photo-note">
                    📷 Pregătește foi și telefonul: la {photoItems === 1 ? 'o problemă' : roCount(photoItems, 'problemă', 'probleme')}{' '}
                    scrii rezolvarea pe hârtie și o fotografiezi.
                  </p>
                )}
                {preview && !practice && !blocked && (
                  <p data-testid="quiz-attempt-rule" className="text-sm font-medium">
                    {attemptRule(preview.maxAttempts, preview.attemptsUsed)}
                  </p>
                )}
                {homeworkDue && (
                  <p data-testid="quiz-homework-due" className="text-sm">
                    Temă — termen: {formatDate(homeworkDue)} ({dueCountdown(homeworkDue, Date.now())})
                  </p>
                )}
                {practice && (
                  <p className="text-sm font-medium" data-testid="quiz-practice-note">
                    Exersare: vezi imediat dacă ai răspuns corect și cum se rezolvă. Nu se acordă notă, nu există
                    cronometru și nu afectează progresul — poți relua cât vrei.
                  </p>
                )}
                <p className="text-sm text-muted-foreground" data-testid="quiz-autosave-note">
                  Răspunsurile se salvează automat pe măsură ce lucrezi. Dacă închizi pagina, poți continua
                  de unde ai rămas din „Testele mele”. Dacă pică internetul, alegerile rămân pe dispozitiv și se trimit
                  singure când revine{!practice && limitMinutes !== null ? ' — dar după ce expiră timpul nu mai pot fi primite' : ''}.
                </p>
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-center gap-2">
                <Link to="/quizzes" className={buttonVariants({ variant: 'outline' })}>Înapoi</Link>
                {!blocked && (
                  <Button onClick={start} disabled={starting} data-testid="quiz-start">
                    {starting ? 'Se pregătește...'
                      : open ? (practice ? 'Continuă exersarea' : 'Continuă testul')
                        : practice ? 'Începe exersarea' : 'Începe testul'}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ----- Taking the quiz -----
  // Numbered over the whole quiz, so a filtered practice keeps the numbers of the test ("I.3"), headings re-shown
  // above the first visible question of each section.
  const numberedAll = numberItems(attempt.quiz.items)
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
  const answeredCount = items.filter(isAnswered).length
  const labelOf = new Map(numbered.map((n) => [n.item.id, n.label]))
  const unanswered = numbered.flatMap((n) => (isAnswered(n.item) ? [] : [{ item: n.item, number: n.label }]))
  const askAboutUnanswered = !practice && !timeUp && unanswered.length > 0
  const tone = timeLeft !== null ? timerTone(timeLeft) : 'normal'
  const uploading = Object.values(saving).some(Boolean)
  const sending = uploading || items.some((item) => sync.statusOf(item.id) === 'saving')
  // One question on screen: the one moved to, the first one to start with.
  const shownIndex = Math.max(0, numbered.findIndex((n) => n.item.id === currentItem))
  const shown = onePerScreen
    ? numbered.slice(shownIndex, shownIndex + 1).map((n) => ({ ...n, heading: n.item.section ? parseSection(n.item.section) : null }))
    : numbered
  function switchOnePerScreen() {
    const next = !onePerScreen
    saveOnePerScreen(next)
    focusAfterRender.current = currentItem ?? numbered[0]?.item.id ?? null
    setOnePerScreen(next)
  }
  function step(by: 1 | -1) {
    const target = numbered[shownIndex + by]
    if (target) goToItem(target.item.id)
  }

  const dialogTitle = practice
    ? 'Termini exersarea?'
    : timeUp
      ? 'Timpul a expirat'
      : askAboutUnanswered
        ? `Ai ${roCount(unanswered.length, 'întrebare', 'întrebări')} fără răspuns`
        : 'Trimiți lucrarea?'
  // An incomplete hand-in of the last try cannot be made up for with a retake: the dialog says so.
  const triesLeft = preview && preview.maxAttempts !== null ? preview.maxAttempts - preview.attemptsUsed : null
  const lastTryLine = triesLeft === null || triesLeft > 1 ? ''
    : preview?.maxAttempts === 1
      ? ' Ai o singură încercare: după ce trimiți, nu mai poți da testul din nou.'
      : ' E ultima ta încercare: după ce trimiți, nu mai poți da testul din nou.'
  // Questions still marked "Revin la ea", in paper order: the hand-in dialog reminds of them.
  const flaggedLeft = !practice && !timeUp ? numbered.filter((n) => flagged.has(n.item.id)) : []
  const flaggedLine = flaggedLeft.length === 0 ? ''
    : ` Ai marcat să revii la ${flaggedLeft.length === 1 ? 'întrebarea' : 'întrebările'} ${flaggedLeft.map((n) => n.label).join(', ')}.`
  const dialogBody = practice
    ? 'Poți relua exersarea oricând.'
    : timeUp
      ? 'Se trimit răspunsurile salvate la timp.'
      : askAboutUnanswered
        ? `${unanswered.length === 1 ? 'Întrebarea' : 'Întrebările'} ${unanswered.map((u) => u.number).join(', ')} ${
            unanswered.length === 1 ? 'nu are' : 'nu au'
          } răspuns. Le poți completa acum sau poți trimite lucrarea așa. După trimitere nu mai poți modifica nimic.${lastTryLine}${flaggedLine}`
        : `După trimitere nu mai poți modifica răspunsurile.${flaggedLine}`

  return (
    <div className="min-h-screen bg-muted p-4 pb-40">
      {timeLeft !== null && (
        <>
          <div
            role="timer"
            data-testid="quiz-timer"
            data-tone={tone}
            className={`fixed inset-x-0 top-0 z-10 border-b p-2 text-center text-sm font-semibold transition-colors ${TIMER_CLASSES[tone]}`}
          >
            {timeUp ? 'Timpul a expirat — se trimite lucrarea...' : (
              <span className={tone === 'danger' ? 'soft-pulse' : undefined}>⏱ Timp rămas: {formatClock(timeLeft)}</span>
            )}
          </div>
          <div aria-live="polite" className="sr-only" data-testid="quiz-timer-announcement">
            {timeUp ? '' : TIMER_ANNOUNCEMENTS[tone]}
          </div>
        </>
      )}
      {practice && (
        <div
          data-testid="quiz-practice-banner"
          className="fixed inset-x-0 top-0 z-10 border-b bg-violet-100 p-2 text-center text-sm font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-200"
        >
          Exersare — răspunsurile se verifică pe loc, fără notă
        </div>
      )}
      <div className={`mx-auto max-w-3xl space-y-4 ${timeLeft !== null || practice ? 'pt-10' : ''}`}>
        <div>
          <h1 className="text-2xl font-semibold">{attempt.quiz.title}</h1>
          {attempt.quiz.description && (
            <p className="text-sm text-muted-foreground">{attempt.quiz.description}</p>
          )}
          {numbered.length > 1 && (
            <Button
              variant="outline"
              size="sm"
              aria-pressed={onePerScreen}
              onClick={switchOnePerScreen}
              data-testid="one-per-screen"
              className={cn('mt-2', onePerScreen && 'border-primary bg-primary/10 text-primary')}
            >
              <GalleryHorizontal aria-hidden="true" />
              O întrebare pe ecran
            </Button>
          )}
          {/* Fullscreen only when asked (and where the browser has it: not on an iPhone). */}
          {!practice && typeof document !== 'undefined' && document.fullscreenEnabled && (
            <Button
              variant="outline"
              size="sm"
              className="mt-2 ml-2"
              data-testid="fullscreen"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen?.()
                else void document.documentElement.requestFullscreen?.().catch(() => undefined)
              }}
            >
              <Maximize aria-hidden="true" />
              Ecran complet
            </Button>
          )}
          {timesLeft > 0 && testRunning && (
            <p data-testid="focus-lost" role="status" className="mt-2 flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-sm text-muted-foreground">
              <EyeOff aria-hidden="true" className="size-4 shrink-0" />
              <span>
                Ai ieșit din test {timesLeft === 1 ? 'o dată' : `de ${timesLeft} ori`}.
                {attempt.focusTracked ? ' Profesorul vede câte ieșiri au fost la acest test.' : ' Răspunsurile rămân salvate.'}
              </span>
            </p>
          )}
          {filtered && (
            <p data-testid="practice-only" className="mt-1 text-sm">
              Exersezi doar ce ai greșit: {roCount(items.length, 'întrebare', 'întrebări')} ·{' '}
              <Link to={`/quizzes/${quizId}/take?mode=practice`} replace className="text-primary hover:underline">
                Exersează tot testul
              </Link>
            </p>
          )}
        </div>

        {(!sync.online || sync.waiting) && (
          <div
            role="status"
            data-testid="connection-banner"
            className={cn(
              'sticky z-10 rounded-lg border border-warning/50 bg-amber-100 p-3 text-sm font-medium text-amber-950 dark:bg-warning/20 dark:text-amber-100',
              timeLeft !== null || practice ? 'top-12' : 'top-2',
            )}
          >
            {sync.online
              ? `Se reîncearcă trimiterea: ${roCount(sync.pendingCount, 'răspuns netrimis', 'răspunsuri netrimise')}.`
              : 'Fără internet — răspunsurile se trimit singure când revine conexiunea.'}
          </div>
        )}

        <div
          className="space-y-4"
          onTouchStart={onePerScreen ? (e) => {
            const touch = e.touches[0]
            swipeStart.current = touch && !startsInSideScroller(e.target, e.currentTarget) ? { x: touch.clientX, y: touch.clientY } : null
          } : undefined}
          onTouchEnd={onePerScreen ? (e) => {
            const start = swipeStart.current
            const touch = e.changedTouches[0]
            swipeStart.current = null
            if (!start || !touch) return
            const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y)
            if (direction) step(direction === 'next' ? 1 : -1)
          } : undefined}
        >
        {shown.map(({ item, label, local, heading }) => (
          <Fragment key={item.id}>
          {heading && <SectionHeadingView heading={heading} />}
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
                  aria-pressed={flagged.has(item.id)}
                  aria-label={`Revin la întrebarea ${label}`}
                  data-testid={`flag-${item.id}`}
                  onClick={() => toggleFlag(item.id)}
                  className={cn('h-9 shrink-0 gap-1.5', flagged.has(item.id) && 'border-warning bg-warning/15 text-warning-foreground')}
                >
                  <Flag aria-hidden="true" className="size-3.5" fill={flagged.has(item.id) ? 'currentColor' : 'none'} />
                  {flagged.has(item.id) ? 'Marcată' : 'Revin la ea'}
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
                        label={`Rezultatul final la cerința ${part.label}), întrebarea ${labelOf.get(item.id)}`}
                        value={partResults[item.id]?.[part.id] ?? ''}
                        disabled={timeUp}
                        hint="Doar numărul, fără unitate de măsură: 12, 0,5 sau 1/2."
                        warning="Nu pare un număr. Scrie doar numărul, fără litere sau unități."
                        onChange={(value) => typePartResult(item.id, part.id, value)}
                        onCommit={() => commitPartResults(item.id, partResults[item.id] ?? {})}
                      />
                    </div>
                  ))}
                </div>
              )}

              {item.type === 'SINGLE_CHOICE' ? (
                <div className="space-y-2">
                  {item.options.map((option, optionIndex) => {
                    const fb = feedback[item.id]
                    const isRight = fb?.correctOptionId === option.id
                    const isWrongPick = fb?.correct === false && selected[item.id] === option.id
                    return (
                    <label
                      key={option.id}
                      className={`${optionRowClass} cursor-pointer ${
                        isRight
                          ? 'border-success bg-success/10'
                          : isWrongPick
                            ? 'border-destructive bg-destructive/10'
                            : selected[item.id] === option.id
                              ? 'border-primary bg-primary/5'
                              : 'border-border hover:bg-muted'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`item-${item.id}`}
                        className={optionRadioClass}
                        checked={selected[item.id] === option.id}
                        disabled={timeUp}
                        onChange={() => choose(item.id, option.id)}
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
                  {feedback[item.id] && (
                    <div data-testid="item-feedback" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                      <p
                        className={`font-medium ${
                          feedback[item.id]?.correct ? 'text-success-foreground' : 'text-destructive'
                        }`}
                      >
                        {feedback[item.id]?.correct
                          ? '✓ Corect!'
                          : `✗ Greșit — răspunsul corect e ${optionLetter(
                              item.options.findIndex((o) => o.id === feedback[item.id]?.correctOptionId),
                            )}), marcat cu ✓.`}
                      </p>
                      {feedback[item.id]?.mistake && <MistakeNote text={feedback[item.id]!.mistake!} />}
                      {feedback[item.id]?.solution && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
                          <MathContent>{feedback[item.id]!.solution!}</MathContent>
                        </div>
                      )}
                      {feedback[item.id]?.enChapter?.ready && <RevisionNote chapter={feedback[item.id]!.enChapter!} newTab />}
                    </div>
                  )}
                </div>
              ) : item.type === 'NUMERIC' ? (
                <div className="space-y-2">
                  <NumberAnswer
                    id={`item-number-${item.id}`}
                    label={`Răspunsul la întrebarea ${labelOf.get(item.id)}`}
                    value={numbers[item.id] ?? ''}
                    disabled={timeUp}
                    onChange={(value) => typeNumber(item.id, value)}
                    onCommit={practice ? undefined : () => commitNumber(item.id, numbers[item.id] ?? '')}
                  >
                    {practice && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="item-number-check"
                        disabled={(numbers[item.id] ?? '').trim() === ''}
                        onClick={() => {
                          delete sentNumbers.current[item.id] // the same number asked again still gets its verdict
                          commitNumber(item.id, numbers[item.id] ?? '')
                        }}
                      >
                        Verifică
                      </Button>
                    )}
                  </NumberAnswer>
                  {feedback[item.id] && (
                    <div data-testid="item-feedback" className="space-y-2 rounded-lg bg-muted p-3 text-sm">
                      <p className={`font-medium ${feedback[item.id]?.correct ? 'text-success-foreground' : 'text-destructive'}`}>
                        {feedback[item.id]?.correct ? '✓ Corect!' : `✗ Greșit — răspunsul corect e ${feedback[item.id]?.correctNumber}.`}
                      </p>
                      {feedback[item.id]?.solution && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
                          <MathContent>{feedback[item.id]!.solution!}</MathContent>
                        </div>
                      )}
                      {feedback[item.id]?.enChapter?.ready && <RevisionNote chapter={feedback[item.id]!.enChapter!} newTab />}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-sm">
                  <p className="text-muted-foreground">
                    Rezolvă pe hârtie, apoi fotografiază rezolvarea și încarc-o aici — până la {MAX_PHOTOS} pagini, în ordine.
                  </p>
                  {pagesOf(item.id).length > 0 && (
                    <ul className="flex flex-wrap gap-3" aria-label={`Pozele tale pentru întrebarea ${labelOf.get(item.id)}`}>
                      {pagesOf(item.id).map((photoId, index) => (
                        <li key={photoId} className="flex flex-col items-start gap-1" data-testid="item-photo-page">
                          <button
                            type="button"
                            onClick={() => setViewingOwn({ itemId: item.id, index })}
                            className="cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            <img
                              src={ownPhotoUrl(attempt.attemptId, item.id, photoId)}
                              alt={`Pagina ${index + 1} a rezolvării, întrebarea ${labelOf.get(item.id)}`}
                              className="h-32 w-auto rounded-lg border bg-background object-contain"
                            />
                          </button>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            Pagina {index + 1}
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              disabled={saving[item.id] || timeUp}
                              onClick={() => removePhoto(item.id, photoId)}
                              aria-label={`Șterge pagina ${index + 1}`}
                            >
                              Șterge
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {pagesOf(item.id).length < MAX_PHOTOS ? (
                    <div className="flex flex-wrap gap-2">
                      {/* On a phone `capture` opens the camera straight away; on a computer it is a file picker. */}
                      <PhotoPicker
                        testId="item-camera"
                        capture
                        primary={pagesOf(item.id).length === 0}
                        disabled={saving[item.id] || timeUp}
                        onPick={(file) => upload(item.id, file)}
                      >
                        <span aria-hidden="true">📷</span>
                        <span>Fă o poză</span>
                      </PhotoPicker>
                      <PhotoPicker
                        testId="item-photo"
                        primary={false}
                        disabled={saving[item.id] || timeUp}
                        onPick={(file) => upload(item.id, file)}
                      >
                        <span aria-hidden="true">🖼️</span>
                        <span>{pagesOf(item.id).length > 0 ? 'Adaugă încă o pagină' : 'Alege o poză din galerie'}</span>
                      </PhotoPicker>
                      {/* 6.2: write the solution on the screen; each drawn page goes up like a photo. */}
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 px-4"
                        data-testid="item-ink"
                        disabled={saving[item.id] || timeUp}
                        onClick={() => setInkItem(item.id)}
                      >
                        <span aria-hidden="true">✍️</span>
                        <span>Scrie pe ecran</span>
                      </Button>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      Ai {MAX_PHOTOS} pagini, cât se poate trimite. Șterge una ca să pui alta în locul ei.
                    </p>
                  )}
                  {pagesOf(item.id).length > 0 && (
                    <p role="status" className="text-success-foreground">
                      ✓ Poză încărcată · {roCount(pagesOf(item.id).length, 'pagină trimisă', 'pagini trimise')}.
                    </p>
                  )}
                  {feedback[item.id]?.solution && (
                    <div data-testid="item-feedback" className="space-y-1 rounded-lg bg-muted p-3">
                      <p className="text-xs font-medium text-muted-foreground">Barem — compară-l cu rezolvarea ta</p>
                      <MathContent>{feedback[item.id]!.solution!}</MathContent>
                    </div>
                  )}
                  {feedback[item.id] && baremLessons(feedback[item.id]!).map(({ chapter, parts }) => (
                    <RevisionNote key={chapter.id} chapter={chapter} parts={parts} newTab />
                  ))}
                </div>
              )}

              {practice && item.hintCount > 0 && (
                <div data-testid="item-hints" className="space-y-2">
                  {(hints[item.id] ?? []).map((text, i) => (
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
                  {(hints[item.id] ?? []).length < item.hintCount && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="hint-button"
                      disabled={hintBusy[item.id]}
                      onClick={() => askHint(item.id, (hints[item.id] ?? []).length + 1)}
                    >
                      {(hints[item.id] ?? []).length === 0 ? 'Vrei un indiciu?' : 'Încă un indiciu'} (
                      {(hints[item.id] ?? []).length}/{item.hintCount})
                    </Button>
                  )}
                </div>
              )}

              {item.type !== 'OPEN' ? (
                <SyncLine status={sync.statusOf(item.id)} />
              ) : (
                saving[item.id] && <p className="text-xs text-muted-foreground">Se salvează...</p>
              )}
              {itemErrors[item.id] && <p className="text-sm text-destructive">{itemErrors[item.id]}</p>}
            </CardContent>
          </Card>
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

      {/* Stays out of the way of the iPhone's home bar: viewport-fit=cover lets the page run under it. */}
      <div data-testid="quiz-bar" className="fixed inset-x-0 bottom-0 border-t bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-3xl space-y-1.5">
          <nav aria-label="Întrebări" className="flex gap-1.5 overflow-x-auto p-1">
            {numbered.map(({ item, label }) => {
              const done = isAnswered(item)
              const unsentYet = sync.statusOf(item.id) !== undefined
              const here = item.id === (currentItem ?? numbered[0]?.item.id)
              const marked = flagged.has(item.id)
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    if (el) navButtons.current.set(item.id, el)
                    else navButtons.current.delete(item.id)
                  }}
                  type="button"
                  aria-label={`Întrebarea ${label}, ${done ? 'cu răspuns' : 'fără răspuns'}${marked ? ', marcată să revii' : ''}${unsentYet ? ', netrimis încă' : ''}`}
                  aria-current={here ? 'step' : undefined}
                  onClick={() => goToItem(item.id)}
                  className={cn(
                    'relative h-11 min-w-11 shrink-0 rounded-lg border px-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9 sm:min-w-9',
                    done ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted',
                    // Where the student is: a thick outline around the button, whether answered or not.
                    here && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                  )}
                >
                  {label}
                  {marked && (
                    <Flag aria-hidden="true" data-testid="nav-flag" className="absolute -top-1.5 -left-1 size-3.5 text-warning" fill="currentColor" />
                  )}
                  {unsentYet && (
                    <span aria-hidden="true" className="absolute -top-1 -right-1 size-2.5 rounded-full bg-warning ring-2 ring-background" />
                  )}
                </button>
              )
            })}
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex items-center gap-2">
            <p data-testid="quiz-answered" className="text-sm text-muted-foreground">
              {answeredCount} / {items.length}
              {/* On a phone the words would push the two buttons onto a row of their own: a screen reader still has them. */}
              <span className="max-sm:sr-only"> {practice ? 'întrebări rezolvate' : 'răspunsuri'}</span>
              {sync.pendingCount > 0 && <span className="max-sm:sr-only"> · {sync.pendingCount} netrimise încă</span>}
            </p>
            <SaveStatus online={sync.online} waiting={sync.waiting} sending={sending} answered={answeredCount} />
            </div>
            <div className="ml-auto flex gap-2">
              {/* The only way out of the test: the app header is hidden here, and an installed app may have no Back. */}
              <Button
                variant="outline"
                onClick={askToLeave}
                disabled={submitting || leaving || timeUp || uploading}
                title={uploading ? 'Așteaptă să se încarce poza' : undefined}
                data-testid="quiz-leave"
                className="h-11 sm:h-8"
              >
                {leaving ? 'Se salvează...' : 'Salvează și ieși'}
              </Button>
              <Button onClick={() => setConfirming(true)} disabled={submitting || leaving} data-testid="quiz-submit" className="h-11 sm:h-8">
                {submitting ? 'Se trimite...' : practice ? 'Termină exersarea' : 'Trimite lucrarea'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title={dialogTitle}
        confirmLabel={practice ? 'Termină exersarea' : askAboutUnanswered ? 'Trimite oricum' : 'Trimite'}
        // With questions left empty the safe way is back to them: that is the main button, handing in the quiet one.
        quietConfirm={askAboutUnanswered}
        onConfirm={() => void submit()}
        onCancel={() => setConfirming(false)}
        finalFocus={() => jumpTarget.current ?? true}
        extraAction={
          askAboutUnanswered ? (
            <Button
              onClick={() => {
                const first = unanswered[0].item.id
                jumpTarget.current = document.getElementById(headingId(first))
                setConfirming(false)
                goToItem(first)
              }}
            >
              Mergi la întrebarea {unanswered[0].number}
            </Button>
          ) : flaggedLeft.length > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                const first = flaggedLeft[0].item.id
                jumpTarget.current = document.getElementById(headingId(first))
                setConfirming(false)
                goToItem(first)
              }}
            >
              Mergi la întrebarea {flaggedLeft[0].label}
            </Button>
          )
        }
      >
        {dialogBody}
        {!practice && !timeUp && (unanswered.length > 0 || flaggedLeft.length > 0) && (
          <div data-testid="hand-in-review" className="mt-3 space-y-2">
            {[
              { title: 'Fără răspuns', list: unanswered.map((u) => ({ id: u.item.id, label: u.number })), marked: false },
              { title: 'Marcate „Revin la ea”', list: flaggedLeft.map((n) => ({ id: n.item.id, label: n.label })), marked: true },
            ].filter((group) => group.list.length > 0).map((group) => (
              <div key={group.title} role="group" aria-label={group.title} className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium text-foreground">{group.title}:</span>
                {group.list.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={`Întrebarea ${label}`}
                    onClick={() => {
                      jumpTarget.current = document.getElementById(headingId(id))
                      setConfirming(false)
                      goToItem(id)
                    }}
                    className={cn(
                      'inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border px-2 text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:h-11 max-sm:min-w-11',
                      group.marked && 'border-warning bg-warning/15',
                    )}
                  >
                    {group.marked && <Flag aria-hidden="true" className="size-3 text-warning" fill="currentColor" />}
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={leaveStep === 'clock'}
        title="Ieși din test?"
        confirmLabel="Ieși"
        cancelLabel="Rămân"
        onConfirm={() => void leave()}
        onCancel={() => setLeaveStep(null)}
      >
        Cronometrul nu se oprește{timeLeft !== null ? `: mai ai ${formatClock(timeLeft)}` : ''}. Poți reveni din „Testele
        mele”; dacă nu revii la timp, lucrarea se trimite singură cu ce ai salvat.
      </ConfirmDialog>

      <ConfirmDialog
        open={unsentOnLeave !== null}
        title={`${unsentOnLeave === 1 ? '1 răspuns n-a ajuns' : `${unsentOnLeave} răspunsuri n-au ajuns`} încă la server`}
        confirmLabel="Ieși oricum"
        cancelLabel="Rămân"
        onConfirm={backToList}
        onCancel={() => setUnsentOnLeave(null)}
        extraAction={<Button variant="outline" onClick={() => void leave()}>Mai așteaptă</Button>}
      >
        Pare că nu ai internet.{' '}
        {unsentOnLeave === 1
          ? 'Răspunsul rămâne pe acest dispozitiv și se trimite singur'
          : 'Răspunsurile rămân pe acest dispozitiv și se trimit singure'}{' '}
        când redeschizi testul de pe el{timeLeft !== null ? ', dacă mai e timp' : ''}. Ca să fie sigur, așteaptă să revină
        conexiunea.
      </ConfirmDialog>

      <ConfirmDialog
        open={unsent !== null}
        title={`${unsent === 1 ? '1 răspuns n-a ajuns' : `${unsent} răspunsuri n-au ajuns`} la server`}
        confirmLabel="Trimite fără ele"
        onConfirm={() => void handIn()}
        onCancel={() => setUnsent(null)}
        extraAction={<Button variant="outline" onClick={() => void submit()}>Mai așteaptă</Button>}
      >
        Pare că nu ai internet. Așteaptă să revină conexiunea și încearcă din nou; dacă trimiți acum, întrebările marcate cu
        punct galben se predau fără răspuns.
      </ConfirmDialog>

      <Dialog open={sessionLost} onOpenChange={(open) => !open && setSessionLost(false)} title="Sesiunea a expirat">
        <p data-testid="session-lost" className="text-sm text-muted-foreground">
          Răspunsurile tale sunt păstrate pe acest dispozitiv și se trimit singure după ce te conectezi din nou; revii
          apoi la acest test.{timeLeft !== null && ' Cronometrul nu se oprește între timp.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setSessionLost(false)}>Mai târziu</Button>
          <Button onClick={signInAgain}>Conectează-te din nou</Button>
        </div>
      </Dialog>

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
          onDone={async (pages) => {
            for (const [index, page] of pages.entries()) await upload(inkItem, await inkPageToFile(page, index))
          }}
          onClose={() => setInkItem(null)}
        />
      )}
    </div>
  )
}

/**
 * The whole paper's state in one word next to the count, so the student never wonders whether their work is kept:
 * "Offline" (sent once the connection is back), "Se salvează…" while something is on its way, "Salvat" otherwise.
 * Only seen: the connection banner and each question's own line already tell a screen reader.
 */
function SaveStatus({ online, waiting, sending, answered }: { online: boolean; waiting: boolean; sending: boolean; answered: number }) {
  const [Icon, text, className] = !online || waiting
    ? [CloudOff, online ? 'Se reîncearcă' : 'Offline', 'text-warning-foreground']
    : sending
      ? [LoaderCircle, 'Se salvează…', 'text-muted-foreground']
      : answered > 0 ? [Check, 'Salvat', 'text-success-foreground'] : [null, '', '']
  if (!Icon) return null
  return (
    <p data-testid="save-status" aria-hidden="true" title={text} className={cn('flex items-center gap-1 text-xs font-medium', className)}>
      <Icon className={cn('size-3.5', Icon === LoaderCircle && 'animate-spin motion-reduce:animate-none')} />
      {/* On a phone the icon alone: with the words the two buttons no longer fit beside the count. */}
      <span className="max-sm:hidden">{text}</span>
    </p>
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
