import { vi } from 'vitest'

/** Just enough IndexedDB for one object store: open, get, put, delete, clear (callbacks fire on the next tick). */
export function fakeIndexedDb(failOpen = false) {
  const data = new Map<string, unknown>()
  const request = <T>(result: () => T) => {
    const r: { result?: T; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } = {}
    setTimeout(() => {
      r.result = result()
      r.onsuccess?.()
    })
    return r
  }
  const store = {
    get: (key: string) => request(() => data.get(key)),
    put: (value: unknown, key: string) => data.set(key, structuredClone(value)),
    delete: (key: string) => data.delete(key),
    clear: () => data.clear(),
  }
  const db = { transaction: () => ({ objectStore: () => store }), createObjectStore: vi.fn() }
  return {
    data,
    factory: {
      open: () => {
        const r: { result?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void } = {}
        setTimeout(() => {
          if (failOpen) return r.onerror?.()
          r.result = db
          r.onupgradeneeded?.()
          r.onsuccess?.()
        })
        return r
      },
    },
  }
}
