import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearCached } from '@/lib/useCached'

// Unmount whatever a test rendered, so tests cannot leak DOM into each other.
// Nor data: what one test loaded must not show up at once in the next (lib/useCached).
afterEach(() => {
  cleanup()
  clearCached()
})
