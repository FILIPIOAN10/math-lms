/**
 * 7.1: follows a live session's event stream (SSE). The events only say that something changed, so on each one - and
 * after every reconnect, when events may have been missed - the page reads its whole state again. If the stream
 * breaks, the browser's EventSource retries by itself; a stream that closes for good is opened again after a pause,
 * and the state is read every few seconds meanwhile, so a phone that lost the stream still follows the class.
 */
export function followLive(url: string, onChange: (event: string) => void, options: {
  /** Injected in tests. */
  open?: (url: string) => EventSource
  pollMs?: number
} = {}): () => void {
  const open = options.open ?? ((u: string) => new EventSource(u, { withCredentials: true }))
  const pollMs = options.pollMs ?? 5000
  let source: EventSource | null = null
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | null = null
  let poll: ReturnType<typeof setInterval> | null = null

  const startPolling = () => {
    if (!poll) poll = setInterval(() => onChange('poll'), pollMs)
  }
  const stopPolling = () => {
    if (poll) clearInterval(poll)
    poll = null
  }

  const connect = () => {
    if (stopped) return
    source = open(url)
    source.onopen = () => {
      stopPolling()
      onChange('open') // resync: events may have been missed while away
    }
    for (const name of ['phase', 'joined', 'count', 'help', 'ended']) {
      source.addEventListener(name, () => onChange(name))
    }
    source.onerror = () => {
      startPolling()
      if (source && source.readyState === 2) { // CLOSED: the browser gave up; try again in a while
        source.close()
        retry = setTimeout(connect, 3000)
      }
    }
  }
  connect()

  return () => {
    stopped = true
    stopPolling()
    if (retry) clearTimeout(retry)
    source?.close()
  }
}
