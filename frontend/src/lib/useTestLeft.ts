import { useEffect, type RefObject } from 'react'
import { flush, track } from '@/lib/usage'

/**
 * Counts a test left without being handed in: another page opened, or the tab closed. `attemptId` null = no test is
 * running; `handedIn` says that leaving the page is the hand-in itself.
 */
export function useTestLeft(attemptId: number | null, page: string, handedIn: RefObject<boolean>) {
  useEffect(() => {
    if (attemptId === null) return
    let counted = false
    const left = () => {
      if (counted || handedIn.current) return
      counted = true
      track('TEST_LEFT', page)
    }
    const onPageHide = () => {
      left()
      flush() // nothing runs after this
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      left()
    }
  }, [attemptId, page, handedIn])
}
