import type { User } from '@/lib/api'

/**
 * What a student may read without internet: the formula sheet and the EN lessons they opened, kept in IndexedDB under
 * `<user>:<key>` with the time the server gave them. Answers, grades and photos are never kept. Everything goes at
 * sign-in and sign-out (lib/queryClient clearCached). Where IndexedDB is missing (old browser, private mode, tests)
 * nothing is kept and the pages need internet, as before.
 */
const DB = 'mathlms-offline'
const STORE = 'copies'
/** Who was signed in last on this device, so the pages below open before the server can say it. */
const USER_KEY = 'mathlms-last-user'

export interface Copy<T> {
  /** ISO time of the answer. */
  savedAt: string
  data: T
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    } catch {
      resolve(null) // missing, or blocked by the browser's settings
    }
  })
}

function ownKey(key: string): string | null {
  const user = lastUser()
  return user && `${user.email}:${key}`
}

export async function saveCopy(key: string, data: unknown): Promise<void> {
  const own = ownKey(key)
  const db = own && await open()
  if (!db) return
  const copy: Copy<unknown> = { savedAt: new Date().toISOString(), data }
  db.transaction(STORE, 'readwrite').objectStore(STORE).put(copy, own)
}

export async function loadCopy<T>(key: string): Promise<Copy<T> | null> {
  const own = ownKey(key)
  const db = own && await open()
  if (!db) return null
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(own)
    request.onsuccess = () => resolve((request.result as Copy<T> | undefined) ?? null)
    request.onerror = () => resolve(null)
  })
}

/** Nothing stays on this device: neither the copies nor whose they were. */
export async function clearOffline(): Promise<void> {
  try {
    localStorage.removeItem(USER_KEY)
  } catch {
    // Blocked storage never kept anyone.
  }
  const db = await open()
  if (db) db.transaction(STORE, 'readwrite').objectStore(STORE).clear()
}

/**
 * Only a student or a parent whose account is open reads without internet: a teacher's device keeps nothing, and an
 * account that may not be used (no agreement) loses what it had.
 */
export function rememberUser(user: User): void {
  const reads = (user.role === 'STUDENT' || user.role === 'PARENT') && user.status === 'ACTIVE' && !user.consentNeeded
  if (!reads) {
    void clearOffline()
    return
  }
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  } catch {
    // Blocked storage: no reading without internet.
  }
}

export function lastUser(): User | null {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as User | null
    return user?.email ? user : null
  } catch {
    return null
  }
}
