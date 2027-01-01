import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createKatexLoader, MISSING_AFTER_MS } from '@/lib/katex'

const render = vi.fn()

describe('KaTeX loading', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('asks again by itself after a file that did not arrive, and everyone waiting gets it', async () => {
    const importer = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(render)
    const katex = createKatexLoader(importer)
    const first = katex.load()
    const second = katex.load()
    await vi.advanceTimersByTimeAsync(1_000)

    expect(await first).toBe(render)
    expect(await second).toBe(render)
    expect(importer).toHaveBeenCalledTimes(2)
    expect(katex.loaded()).toBe(render)
    expect(katex.isMissing()).toBe(false)
  })

  it('says the formulas are missing when every try fails, and a later formula starts again', async () => {
    const importer = vi.fn().mockRejectedValue(new Error('offline'))
    const katex = createKatexLoader(importer)
    const told = vi.fn()
    katex.subscribe(told)
    const failed = expect(katex.load()).rejects.toThrow('offline')
    await vi.advanceTimersByTimeAsync(12_000)
    await failed
    expect(importer).toHaveBeenCalledTimes(4)
    expect(katex.isMissing()).toBe(true)
    expect(told).toHaveBeenCalledTimes(1)

    importer.mockResolvedValue(render)
    await katex.load()
    expect(katex.isMissing()).toBe(false)
  })

  it('says it too when the file never answers, and takes it back when it comes', async () => {
    let arrive: (r: typeof render) => void = () => undefined
    const katex = createKatexLoader(() => new Promise((resolve) => { arrive = resolve }))
    const waiting = katex.load()
    await vi.advanceTimersByTimeAsync(MISSING_AFTER_MS)
    expect(katex.isMissing()).toBe(true)

    arrive(render)
    await waiting
    expect(katex.isMissing()).toBe(false)
  })
})
