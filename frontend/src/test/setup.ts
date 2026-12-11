import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { notifyManager } from '@tanstack/react-query'
import { afterEach } from 'vitest'
import { queryClient } from '@/lib/queryClient'
import { clearCached } from '@/lib/useCached'
import { loadKatex } from '@/lib/katex'

// Unmount whatever a test rendered, so tests cannot leak DOM into each other.
// Nor data: what one test loaded must not show up at once in the next (lib/useCached).
afterEach(() => {
  cleanup()
  clearCached()
})

// Server data (lib/queryClient): a failed load shows its error at once instead of retrying a second later, and query
// updates reach React on a microtask, not a timer - tests with fake timers still see them.
queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 }, mutations: { retry: 0 } })
notifyManager.setScheduler(queueMicrotask)

// KaTeX loads on first use in the app (lib/katex); tests look for typeset formulas right after a render, so it is
// here before any test runs.
await loadKatex()
