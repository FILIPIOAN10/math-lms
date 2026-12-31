import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followLive } from '@/lib/liveEvents'

/** A stand-in for EventSource: the test fires its events by hand. */
class FakeSource {
  readyState = 1
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  closed = false
  private listeners = new Map<string, () => void>()
  url: string
  constructor(url: string) { this.url = url }
  addEventListener(name: string, fn: () => void) { this.listeners.set(name, fn) }
  fire(name: string) { this.listeners.get(name)?.() }
  close() { this.closed = true; this.readyState = 2 }
}

describe('followLive', () => {
  let sources: FakeSource[]
  const open = (url: string) => {
    const s = new FakeSource(url)
    sources.push(s)
    return s as unknown as EventSource
  }
  beforeEach(() => {
    sources = []
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('reads the state again on open and on each named event', () => {
    const onChange = vi.fn()
    followLive('/api/live/1/events', onChange, { open })
    expect(sources[0].url).toBe('/api/live/1/events')
    sources[0].onopen!()
    for (const name of ['phase', 'joined', 'count', 'help', 'ended']) sources[0].fire(name)
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['open', 'phase', 'joined', 'count', 'help', 'ended'])
  })

  it('a broken stream polls until it opens again', () => {
    const onChange = vi.fn()
    followLive('/e', onChange, { open, pollMs: 1000 })
    sources[0].onerror!() // still CONNECTING: the browser retries by itself
    vi.advanceTimersByTime(2500)
    expect(onChange.mock.calls.filter((c) => c[0] === 'poll')).toHaveLength(2)
    sources[0].onopen!()
    onChange.mockClear()
    vi.advanceTimersByTime(5000)
    expect(onChange).toHaveBeenCalledTimes(0)
    expect(sources).toHaveLength(1)
  })

  it('a stream closed for good is opened again after a pause', () => {
    followLive('/e', vi.fn(), { open, pollMs: 1000 })
    sources[0].readyState = 2
    sources[0].onerror!()
    expect(sources[0].closed).toBe(true)
    vi.advanceTimersByTime(3000)
    expect(sources).toHaveLength(2)
  })

  it('stopping closes the stream, the polling and any pending reconnect', () => {
    const onChange = vi.fn()
    const stop = followLive('/e', onChange, { open, pollMs: 1000 })
    sources[0].readyState = 2
    sources[0].onerror!()
    stop()
    vi.advanceTimersByTime(10_000)
    expect(sources).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
  })
})
