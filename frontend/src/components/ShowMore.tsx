import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** One at a time while scrolling (a card of formulas costs a phone ~0.1 s, ten at once would be felt); a press asks for ten. */
const NEAR = 1
const PRESSED = 10

/** Under a list that grows (useGrowingList): asks for more by itself when it comes near the screen, or when pressed. */
export function ShowMore({ remaining, onMore }: { remaining: number; onMore: (count: number) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const latest = useRef(onMore)
  useEffect(() => { latest.current = onMore })
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && latest.current(NEAR), { rootMargin: '1500px 0px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [remaining]) // watched afresh after each step: still near the screen means more again
  if (remaining <= 0) return null
  return (
    <div className="flex justify-center">
      <Button ref={ref} variant="outline" onClick={() => onMore(PRESSED)}>Arată încă (mai sunt {remaining})</Button>
    </div>
  )
}
