import { afterEach, describe, expect, it, vi } from 'vitest'
import { RELOAD_GAP_MS, onStaleChunk, reloadOnStaleChunks, reloadState } from '@/lib/staleBuild'

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) }
}

/** What Vite's loader dispatches when a page's file is gone (404 after a deploy). */
const missingChunk = () => new Event('vite:preloadError', { cancelable: true })

afterEach(() => {
  reloadState.forNewBuild = false
  sessionStorage.clear()
})

describe('onStaleChunk', () => {
  it('reloads the page once for the new build and keeps the error from being thrown', () => {
    const reload = vi.fn()
    const event = missingChunk()

    expect(onStaleChunk(event, { storage: memoryStorage(), now: 1_000_000, reload })).toBe(true)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(reloadState.forNewBuild).toBe(true)
  })

  it('does not reload in a loop: a file still missing right after a reload is a real fault, the error screen shows', () => {
    const storage = memoryStorage()
    onStaleChunk(missingChunk(), { storage, now: 1_000_000, reload: vi.fn() })
    reloadState.forNewBuild = false // the reloaded page starts afresh
    const reload = vi.fn()
    const event = missingChunk()

    expect(onStaleChunk(event, { storage, now: 1_000_000 + RELOAD_GAP_MS - 1, reload })).toBe(false)

    expect(reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    expect(reloadState.forNewBuild).toBe(false)
  })

  it('reloads again for a later deploy', () => {
    const storage = memoryStorage()
    onStaleChunk(missingChunk(), { storage, now: 1_000_000, reload: vi.fn() })
    const reload = vi.fn()

    expect(onStaleChunk(missingChunk(), { storage, now: 1_000_000 + RELOAD_GAP_MS, reload })).toBe(true)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('without session storage it cannot rule out a loop, so it leaves the reload to the person', () => {
    const denied = () => {
      throw new Error('denied')
    }
    const reload = vi.fn()

    expect(onStaleChunk(missingChunk(), { storage: { getItem: denied, setItem: denied }, now: 1, reload })).toBe(false)

    expect(reload).not.toHaveBeenCalled()
  })
})

describe('reloadOnStaleChunks', () => {
  it('listens for the event Vite dispatches on the window, until stopped', () => {
    const reload = vi.fn()
    const stop = reloadOnStaleChunks(reload)

    window.dispatchEvent(missingChunk())
    expect(reload).toHaveBeenCalledTimes(1)

    stop()
    sessionStorage.clear()
    window.dispatchEvent(missingChunk())
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
