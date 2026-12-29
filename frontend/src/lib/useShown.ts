import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

/** How far each visited page had grown: Back returns to the place in the list, so what was above it must be there. */
const grown = new Map<string, number>()

/**
 * A long list a phone could not draw at once (cards full of formulas): its first `first` items, then as many more as
 * `more` is asked for (<ShowMore>). A new address, a filter included, starts again from the top.
 */
export function useGrowingList(first: number): { shown: number; more: (count: number) => void } {
  const { key } = useLocation()
  const [state, setState] = useState({ key, shown: grown.get(key) ?? first })
  const shown = state.key === key ? state.shown : grown.get(key) ?? first
  return {
    shown,
    more: (count) => {
      grown.set(key, shown + count)
      setState({ key, shown: shown + count })
    },
  }
}

/**
 * Something long that must end up whole on the page (a lesson: searching in the page finds all of it): `first` items
 * now, the others one at a time, with a pause between them in which the page answers a tap.
 */
export function useInTurns(total: number, first: number): number {
  const [added, setAdded] = useState(0)
  const shown = Math.min(total, first + added)
  useEffect(() => {
    if (shown >= total) return
    const timer = setTimeout(() => setAdded((n) => n + 1), 30)
    return () => clearTimeout(timer)
  }, [shown, total])
  return shown
}
