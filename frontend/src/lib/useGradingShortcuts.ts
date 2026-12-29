import { useEffect, useRef } from 'react'
import { activePicker, givePoints, gradingKey, stepPicker } from '@/lib/gradingKeys'
import { toast } from '@/lib/toast'

/** The keys of the grading page (lib/gradingKeys): points and questions always, the rest on an open paper only. */
export function useGradingShortcuts({ active, onHelp, paper }: {
  /** Something is being graded: on the queue the keys do nothing. */
  active: boolean
  onHelp: () => void
  /** The open paper; null question by question. */
  paper: {
    /** Still to finalise, and not being finalised right now. */
    open: boolean
    allGraded: boolean
    onFinish: () => void
    /** The next paper of the list (1) or the one before (-1). */
    onStep: (step: 1 | -1) => void
  } | null
}) {
  // Read through a ref so the listener always sees this render's paper and list.
  const onGradingKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onGradingKey.current = (e) => {
    if (!active) return
    const key = gradingKey(e, document.querySelector('[role="dialog"]') !== null)
    if (!key) return
    if (typeof key === 'object') {
      // A digit with no question being graded: the points go to the active one (lib/gradingKeys) and focus moves on.
      const picker = activePicker(document, document.activeElement)
      if (!picker) return
      e.preventDefault()
      if (givePoints(document, picker, key.value) === 'too-high') {
        toast({ message: `Întrebarea are maxim ${picker.querySelectorAll('[role="radio"]').length - 1}p.`, tone: 'warning', key: 'points-max' })
      }
      return
    }
    if (key === 'itemNext' || key === 'itemPrev') {
      if (stepPicker(document, document.activeElement, key === 'itemNext' ? 1 : -1)) e.preventDefault()
      return
    }
    if (key === 'help') {
      e.preventDefault()
      onHelp()
      return
    }
    if (!paper) return // N / P / C / Enter: one paper at a time only
    e.preventDefault()
    if (key === 'finish') {
      if (!paper.open) return
      if (!paper.allGraded) {
        toast({ message: 'Mai sunt întrebări fără punctaj.', tone: 'warning', key: 'points-missing' })
        return
      }
      paper.onFinish()
    } else if (key === 'comment') {
      const box = document.querySelector<HTMLTextAreaElement>('[data-grading-comment]')
      box?.scrollIntoView?.({ block: 'center' })
      box?.focus({ preventScroll: true })
    } else {
      paper.onStep(key === 'next' ? 1 : -1)
    }
  }
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onGradingKey.current(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])
}
