import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { revealQuizHint, saveQuizAnswer, type AnswerFeedback, type Confidence, type StartedAttemptDto } from '@/lib/api'
import { storedPending } from '@/lib/answerQueue'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { toast } from '@/lib/toast'
import { useAnswerSync } from '@/lib/useAnswerSync'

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

/**
 * The answers of a test being taken (TakeQuizPage): what is chosen and typed on each question, the practice verdicts
 * and hints, and the queue that sends them (useAnswerSync) - a grilă at once, a typed number or result after a pause.
 * `restore` puts back what the server has plus what waits on this device, after a start or a resume.
 * `onSendFailed` sees every failed send (the session may have ended); `onRejected` a real refusal (time may be up).
 */
export function useQuizAnswers({
  attempt,
  practice,
  onSendFailed,
  onRejected,
}: {
  attempt: StartedAttemptDto | null
  practice: boolean
  onSendFailed: (e: unknown) => void
  onRejected: (e: unknown) => void
}) {
  const [selected, setSelected] = useState<Record<number, number>>({})
  // itemId -> how sure the student said they were of the grilă answer (V117, a test with no timer); travels with it
  const [confidence, setConfidence] = useState<Record<number, Confidence | null>>({})
  const [numbers, setNumbers] = useState<Record<number, string>>({}) // itemId -> the number typed
  // itemId -> part id -> the final result typed for that requirement of an open problem (V72)
  const [partResults, setPartResults] = useState<Record<number, Record<number, string>>>({})
  const [feedback, setFeedback] = useState<Record<number, AnswerFeedback | undefined>>({}) // practice only
  const [hints, setHints] = useState<Record<number, string[]>>({}) // itemId -> hints revealed so far (practice only)
  const [hintBusy, setHintBusy] = useState<Record<number, boolean>>({})
  const [saving, setSaving] = useState<Record<number, boolean>>({})
  const [itemErrors, setItemErrors] = useState<Record<number, string | undefined>>({})
  // The choice the server has for each grilă: where the radio goes back to if the server refuses a newer one.
  const confirmed = useRef<Record<number, number>>({})
  // The number last queued for each numeric question, and the pause that sends it once the student stops typing.
  const sentNumbers = useRef<Record<number, string>>({})
  const numberTimers = useRef(new Map<number, number>())
  // The same for an open problem's typed results: the set last queued (see partResultsKey), and its pause.
  const sentPartResults = useRef<Record<number, string>>({})
  const partResultTimers = useRef(new Map<number, number>())

  // Feature 2: grilă answers go through a queue kept in this browser, so a lost connection loses nothing.
  const sync = useAnswerSync({
    attemptId: attempt?.attemptId ?? null,
    send: async (answer, clientId) => {
      try {
        const client = { clientId, clientSeq: answer.seq }
        return await (answer.optionId !== null && answer.confidence
          ? saveQuizAnswer(attempt!.attemptId, answer.itemId, answer.optionId, client, answer.confidence)
          : saveQuizAnswer(attempt!.attemptId, answer.itemId, answer.partValues ?? answer.value ?? answer.optionId!, client))
      } catch (e) {
        onSendFailed(e)
        throw e
      }
    },
    onSaved: (answer, result) => {
      if (answer.partValues) return // typed results bring no verdict: a practice keeps the barem its photo brought
      if (answer.optionId !== null) confirmed.current[answer.itemId] = answer.optionId
      setFeedback((s) => ({ ...s, [answer.itemId]: result ?? undefined })) // null in a graded test: nothing is revealed
    },
    onRejected: (answer, e, superseded) => {
      // A real refusal (not the connection): the radio goes back to what the server has - unless a newer choice is
      // already on its way, which the radio shows. A typed number stays in its box.
      if (answer.optionId !== null) {
        if (superseded) {
          onRejected(e) // the newer choice decides what the question shows
          return
        }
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
      onRejected(e)
    },
  })

  function setItemBusy(itemId: number, busy: boolean) {
    setSaving((s) => ({ ...s, [itemId]: busy }))
  }
  function setItemError(itemId: number, message: string | undefined) {
    setItemErrors((s) => ({ ...s, [itemId]: message }))
  }


  /** After a start or a resume: the server's answers, then the ones waiting on this device - and a word that they are back. */
  function restore(data: StartedAttemptDto) {
    const restoredChoices: Record<number, number> = {}
    const restoredConfidence: Record<number, Confidence | null> = {}
    const restoredNumbers: Record<number, string> = {}
    const restoredPartResults: Record<number, Record<number, string>> = {}
    const restoredFeedback: Record<number, AnswerFeedback | undefined> = {}
    for (const answer of data.answers) {
      if (answer.selectedOptionId !== null) restoredChoices[answer.itemId] = answer.selectedOptionId
      if (answer.confidence) restoredConfidence[answer.itemId] = answer.confidence
      if (answer.numericAnswer) restoredNumbers[answer.itemId] = answer.numericAnswer
      if (answer.partAnswers && Object.keys(answer.partAnswers).length > 0) {
        restoredPartResults[answer.itemId] = { ...answer.partAnswers }
      }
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
      else if (waiting.optionId !== null) {
        restoredChoices[waiting.itemId] = waiting.optionId
        restoredConfidence[waiting.itemId] = waiting.confidence ?? null // it belongs to that choice
      } else restoredNumbers[waiting.itemId] = waiting.value ?? ''
    }
    setSelected(restoredChoices)
    setConfidence(restoredConfidence)
    setNumbers(restoredNumbers)
    setPartResults(restoredPartResults)
    setFeedback(restoredFeedback)
    setHints(Object.fromEntries(data.revealedHints.map((r) => [r.itemId, r.hints])))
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
    sync.enqueue(itemId, optionId, false, confidence[itemId] ?? null) // what the student said still shows, so it goes too
  }

  /**
   * "Cât de bine o știi?" next to a chosen grilă (V117): the choice goes again with it, through the same queue, so the
   * two never arrive out of order. Tapping the chosen one again takes it back (null). Never graded.
   */
  function rate(itemId: number, value: Confidence | null) {
    if (!attempt) return
    setConfidence((s) => ({ ...s, [itemId]: value }))
    const optionId = selected[itemId]
    if (optionId === undefined) return // sent with the choice, once there is one
    setItemError(itemId, undefined)
    sync.enqueue(itemId, optionId, false, value)
  }

  /** Sends the number in the box, unless it is what the server already has or has on its way. */
  function commitNumber(itemId: number, value: string) {
    window.clearTimeout(numberTimers.current.get(itemId))
    numberTimers.current.delete(itemId)
    // In a test the number already waits on the device (typeNumber) and must be let go even when unchanged.
    if (practice && (sentNumbers.current[itemId] ?? '') === value.trim()) return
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
    sync.enqueue(itemId, value.trim(), true) // on the device at once, sent after the pause
    window.clearTimeout(numberTimers.current.get(itemId))
    numberTimers.current.set(itemId, window.setTimeout(() => commitNumber(itemId, value), NUMBER_PAUSE_MS))
  }

  /** "Verifică" in a practice: the same number asked again still gets its verdict. */
  function checkNumber(itemId: number) {
    delete sentNumbers.current[itemId]
    commitNumber(itemId, numbers[itemId] ?? '')
  }

  return {
    selected, confidence, numbers, partResults, feedback, setFeedback, hints, hintBusy, saving, itemErrors, setItemBusy,
    setItemError, sync, restore, askHint, choose, rate, typeNumber, commitNumber, checkNumber, typePartResult,
    commitPartResults, commitTypedNumbers,
  }
}
