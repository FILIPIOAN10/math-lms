import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearCached } from '@/lib/useCached'
import { loadKatex } from '@/lib/katex'

// Unmount whatever a test rendered, so tests cannot leak DOM into each other.
// Nor data: what one test loaded must not show up at once in the next (lib/useCached).
afterEach(() => {
  cleanup()
  clearCached()
})

// KaTeX loads on first use in the app (lib/katex); tests look for typeset formulas right after a render, so it is
// here before any test runs.
await loadKatex()
