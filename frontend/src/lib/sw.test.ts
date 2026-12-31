import { describe, expect, it, vi } from 'vitest'
import source from '../../public/sw.js?raw'

/**
 * public/sw.js is plain JavaScript run by the browser, outside the bundle. Here it runs with fake
 * `caches` and `fetch`, and the test fires the events a browser would - to pin the rules that matter most: nothing
 * under /api is ever answered by the worker, pages come from the network while there is one, hashed assets from the cache.
 */
const ORIGIN = 'https://mate.exemplu.ro'

interface FakeResponse {
  ok: boolean
  body: string
  redirected: boolean
  headers: Headers
  clone: () => FakeResponse
}
const response = (body: string, ok = true, { type = 'text/html; charset=utf-8', redirected = false } = {}): FakeResponse => ({
  ok, body, redirected, headers: new Headers({ 'Content-Type': type }), clone: () => response(body, ok, { type, redirected }),
})

function worker(network: (url: string) => Promise<FakeResponse>) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const stores = new Map<string, Map<string, FakeResponse>>()
  const keyOf = (r: string | { url: string }) => (typeof r === 'string' ? new URL(r, ORIGIN).href : r.url)
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (r: string | { url: string }) => store.get(keyOf(r)),
      put: async (r: string | { url: string }, res: FakeResponse) => void store.set(keyOf(r), res),
      addAll: async (urls: string[]) => urls.forEach((u) => store.set(keyOf(u), response(`precached ${u}`))),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (r: { url: string }) => store.delete(keyOf(r)),
    }
  }
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (r: string) => {
      for (const store of stores.values()) {
        const hit = store.get(keyOf(r))
        if (hit) return hit
      }
      return undefined
    },
  }
  const fetchSpy = vi.fn((request: { url: string } | string) => network(keyOf(request)))
  const self = {
    addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => undefined) },
    location: { origin: ORIGIN },
  }
  // The worker's globals are this function's parameters: it sees the fakes, never the test's own window.
  new Function('self', 'caches', 'fetch', source)(self, caches, fetchSpy)

  /** Fires a fetch event; returns what the worker answered with, or null when it let the browser handle it. */
  async function request(url: string, init: { method?: string; mode?: string } = {}) {
    let answered = null as Promise<FakeResponse> | null
    const after: Promise<unknown>[] = []
    listeners.fetch({
      request: { url: new URL(url, ORIGIN).href, method: init.method ?? 'GET', mode: init.mode ?? 'cors' },
      respondWith: (p: Promise<FakeResponse>) => (answered = p),
      waitUntil: (p: Promise<unknown>) => after.push(p),
    })
    const answer = answered ? await answered : null
    await Promise.all(after)
    return answer
  }
  async function lifecycle(type: 'install' | 'activate') {
    let done: Promise<unknown> = Promise.resolve()
    listeners[type]({ waitUntil: (p: Promise<unknown>) => (done = p) })
    await done
  }
  return { request, lifecycle, fetchSpy, stores, self }
}

describe('service worker (public/sw.js)', () => {
  it('never answers for the API, sign-in, the actuator, other sites or anything but GET', async () => {
    const sw = worker(async () => response('net'))
    for (const url of ['/api/quiz/attempts/5/result', '/api/quiz/attempts/5/responses/6/photos/7', '/oauth2/authorization/google',
      '/login/oauth2/code/google', '/actuator/health', 'https://altundeva.ro/assets/x.js']) {
      expect(await sw.request(url), url).toBeNull()
    }
    expect(await sw.request('/assets/app-123.js', { method: 'POST' })).toBeNull()
    expect(sw.fetchSpy).not.toHaveBeenCalled()
  })

  it('takes pages from the network, and without it opens the app from the last page seen, at any address', async () => {
    let network = async () => response('<html>build 1</html>')
    const sw = worker(() => network())
    await sw.lifecycle('install')

    await sw.request('/quizzes', { mode: 'navigate' })
    network = async () => response('<html>build 2</html>')
    expect((await sw.request('/quizzes', { mode: 'navigate' }))!.body).toBe('<html>build 2</html>')
    network = () => Promise.reject(new TypeError('offline'))
    expect((await sw.request('/fisa-formule', { mode: 'navigate' }))!.body).toBe('<html>build 2</html>')
    // one page, not one per address: an address can carry a token
    expect([...sw.stores.get('math-lms-shell-v3')!.keys()].filter((url) => !/offline|icon/.test(url))).toEqual([`${ORIGIN}/index.html`])
  })

  it('shows the offline page when no page was seen yet', async () => {
    const sw = worker(() => Promise.reject(new TypeError('offline')))
    await sw.lifecycle('install')
    expect((await sw.request('/quizzes', { mode: 'navigate' }))!.body).toBe('precached /offline.html')
  })

  it.each([
    ['a proxy error', '/quizzes', response('502', false)],
    ['a redirect', '/quizzes', response('altă pagină', true, { redirected: true })],
    ['a file opened by itself', '/icon-192.png', response('png', true, { type: 'image/png' })],
    ['the offline page', '/offline.html', response('ești offline')],
  ])('never keeps %s as the app', async (_, url, answer) => {
    let online = true
    const sw = worker(async () => (online ? answer : Promise.reject(new TypeError('offline'))))
    await sw.lifecycle('install')
    expect((await sw.request(url, { mode: 'navigate' }))!.body).toBe(answer.body)
    online = false
    expect((await sw.request('/quizzes', { mode: 'navigate' }))!.body).toBe('precached /offline.html')
  })

  it('keeps hashed assets once fetched and serves them from the cache after that', async () => {
    const sw = worker(async (url) => response(`file ${url}`))

    await sw.request('/assets/index-abc123.js')
    const again = await sw.request('/assets/index-abc123.js')

    expect(again!.body).toBe(`file ${ORIGIN}/assets/index-abc123.js`)
    expect(sw.fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('does not keep a failed asset response', async () => {
    const sw = worker(async () => response('not found', false))

    await sw.request('/assets/gone.js')
    await sw.request('/assets/gone.js')

    expect(sw.fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('on activation drops the caches of earlier versions and takes over open pages', async () => {
    const sw = worker(async () => response('x'))
    sw.stores.set('math-lms-assets-v0', new Map())
    await sw.lifecycle('install')
    await sw.request('/assets/a.js')

    await sw.lifecycle('activate')

    expect([...sw.stores.keys()].sort()).toEqual(['math-lms-assets-v3', 'math-lms-shell-v3'])
    expect(sw.self.clients.claim).toHaveBeenCalled()
  })
})
