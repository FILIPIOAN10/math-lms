/*
 * Math LMS service worker (E11 PWA). Deliberately small. It keeps the app's own files, never anyone's data:
 *   - /api, sign-in and /actuator are never touched: answers, grades and a minor's photos stay out of any cache,
 *     and every request still reaches the server with its cookies (the browser handles them as if there were no worker)
 *   - pages (navigations) always come from the network, so a deploy is visible on the next click; the last one is kept
 *     (every address serves the same empty page) and answers when the network is down, so the app still opens and shows
 *     the formulas and lessons it kept itself (src/lib/offlineStore.ts). Before any page was kept: "Ești offline"
 *   - /assets/* (Vite's content-hashed JS/CSS: a new build means new names) come from the cache once seen
 * The file name never changes and nginx serves it with Cache-Control: no-cache, so the browser checks it on every visit.
 * Changing anything below? Bump VERSION so the old caches are dropped.
 */
const VERSION = 'v4'
const SHELL_CACHE = `math-lms-shell-${VERSION}`
const ASSET_CACHE = `math-lms-assets-${VERSION}`
const OFFLINE_URL = '/offline.html'
const APP_URL = '/index.html' // the key the app's page is kept under, whatever the address it was asked at
const PRECACHE = [OFFLINE_URL, '/icon-192.png', '/favicon-32.png']
const NETWORK_ONLY = ['/api/', '/oauth2/', '/login/oauth2/', '/actuator/']
const MAX_ASSETS = 160 // the build has about 260 files: too few kept would push out the app's first one, and nothing opens offline

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)))
  self.skipWaiting() // nothing here can break a page already open: take over straight away
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== SHELL_CACHE && n !== ASSET_CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data?.text() ?? '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Math LMS', {
      body: data.body || '',
      tag: data.tag,
      data: { link: data.link || '/' },
      icon: '/icon-192.png',
      badge: '/favicon-32.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data?.link || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const current = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (current) return current.focus().then(() => current.navigate(link))
      return self.clients.openWindow(link)
    }),
  )
})

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    // cookieStore is not implemented by every browser. In that case the next visit to Account can re-subscribe.
    const csrf = await self.cookieStore?.get('XSRF-TOKEN')
    if (!csrf?.value) return
    const keyResponse = await fetch('/api/push/public-key', { credentials: 'same-origin' })
    if (!keyResponse.ok) return
    const { publicKey } = await keyResponse.json()
    const registration = self.registration
    const subscription = event.newSubscription || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(publicKey),
    })
    const json = subscription.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return
    await fetch('/api/push/subscriptions', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf.value },
      body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
    })
  })())
})

function decodeKey(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (NETWORK_ONLY.some((prefix) => url.pathname.startsWith(prefix))) return

  if (request.mode === 'navigate') {
    event.respondWith(page(event))
    return
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
  }
  // anything else (icons, the manifest): the browser's normal handling
})

async function page(event) {
  try {
    const response = await fetch(event.request)
    const html = response.headers.get('Content-Type')?.startsWith('text/html')
    if (response.ok && html && !response.redirected && new URL(event.request.url).pathname !== OFFLINE_URL) {
      const copy = response.clone()
      event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put(APP_URL, copy)).catch(() => undefined))
    }
    return response
  } catch {
    return (await caches.match(APP_URL)) || caches.match(OFFLINE_URL)
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) {
    await cache.put(request, response.clone())
    await trim(cache)
  }
  return response
}

/** Old builds' files pile up: keep the newest MAX_ASSETS (the cache keeps insertion order). */
async function trim(cache) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)))
}
