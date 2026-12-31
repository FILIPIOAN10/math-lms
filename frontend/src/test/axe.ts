import axe from 'axe-core'
import { cleanup } from '@testing-library/react'
import { afterEach, expect, vi } from 'vitest'

/**
 * The accessibility problems axe finds in `root`, one line each ("rule: what, where"). jsdom draws nothing, so the
 * rules that need a layout are off: colour contrast (checked on the theme in lib/contrast.test.ts) and "region" (a
 * piece rendered on its own sits outside the app's landmarks). Frames are left alone: ours only show another site.
 */
export async function axeViolations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run(root, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    resultTypes: ['violations'],
    iframes: false,
  })
  return result.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${v.help} — ${n.target.join(' ')}`))
}

/**
 * Called once at the top of a page's test file: whatever each test leaves on the screen (empty, loaded, an error, an
 * open dialog) goes through axe. On every page - see pagesA11y.test.ts.
 */
export function axeAfterEach() {
  afterEach(async ({ task }) => {
    if (task.result?.state === 'fail') return // its own failure says more
    vi.useRealTimers() // axe waits on timers
    try {
      expect(await axeViolations()).toEqual([])
    } finally {
      cleanup() // a failed hook skips the shared one in setup.ts, and the next test would find this page still there
    }
  })
}
