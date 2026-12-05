import { useEffect, useRef, useState, type TouchEvent } from 'react'
import type { StartedAttemptDto } from '@/lib/api'
import { loadFlags, saveFlags, toggled } from '@/lib/flags'
import { readOnePerScreen, saveOnePerScreen, startsInSideScroller, swipeDirection } from '@/lib/onePerScreen'

/** The id of a question's heading: the bar, the hand-in dialog and one-per-screen move the focus to it. */
export const headingId = (itemId: number) => `item-heading-${itemId}`

/**
 * Where the student is in a test being taken (TakeQuizPage): the question being read (followed while scrolling, or
 * moved to in one-per-screen), "Revin la ea" marks, the move to a question with its heading focused, the switch to
 * one question per screen, and the swipe that steps through them there.
 */
export function useQuestionNavigation(attempt: StartedAttemptDto | null) {
  // The question being read: the card crossing a band just above the middle of the screen. The bottom bar shows it
  // apart from "answered", so a student always knows where they are; null until the first scroll means the first one.
  // The last card(s) of a test can never scroll up into that band, so at the very bottom of the page the last one wins.
  const [currentItem, setCurrentItem] = useState<number | null>(null)
  // "O întrebare pe ecran" (lib/onePerScreen): only the current question is drawn, Înainte / Înapoi and a swipe move.
  const [onePerScreen, setOnePerScreen] = useState(readOnePerScreen)
  // The question whose heading takes the focus once it is drawn (after a move in one-per-screen, or a switch of mode).
  const focusAfterRender = useRef<number | null>(null)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  // "Revin la ea": the questions marked to come back to, kept per attempt on this device (lib/flags).
  const [flagged, setFlagged] = useState<Set<number>>(new Set())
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
  // A long test scrolls the bar sideways: keep the current question's button in it.
  useEffect(() => {
    if (currentItem !== null) navButtons.current.get(currentItem)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [currentItem])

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

  /** "O întrebare pe ecran" on or off; the focus stays on the current question (or `firstId` before any move). */
  function switchOnePerScreen(firstId: number | null) {
    const next = !onePerScreen
    saveOnePerScreen(next)
    focusAfterRender.current = currentItem ?? firstId
    setOnePerScreen(next)
  }

  /** One-per-screen only: a sideways swipe calls `step` (not one that starts in a table or formula scrolling sideways). */
  function swipeHandlers(step: (by: 1 | -1) => void) {
    if (!onePerScreen) return {}
    return {
      onTouchStart: (e: TouchEvent<HTMLElement>) => {
        const touch = e.touches[0]
        swipeStart.current = touch && !startsInSideScroller(e.target, e.currentTarget) ? { x: touch.clientX, y: touch.clientY } : null
      },
      onTouchEnd: (e: TouchEvent<HTMLElement>) => {
        const start = swipeStart.current
        const touch = e.changedTouches[0]
        swipeStart.current = null
        if (!start || !touch) return
        const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y)
        if (direction) step(direction === 'next' ? 1 : -1)
      },
    }
  }

  return { currentItem, onePerScreen, flagged, toggleFlag, navButtons, goToItem, switchOnePerScreen, swipeHandlers }
}
