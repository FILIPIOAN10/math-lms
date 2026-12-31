import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/lib/api'
import { clearOffline, lastUser, loadCopy, rememberUser, saveCopy } from '@/lib/offlineStore'
import { fakeIndexedDb } from '@/test/fakeIndexedDb'

const ana: User = { email: 'ana@x.ro', fullName: 'Ana', role: 'STUDENT', status: 'ACTIVE' }
const dan: User = { ...ana, email: 'dan@x.ro', fullName: 'Dan' }

describe('offlineStore', () => {
  let db: ReturnType<typeof fakeIndexedDb>
  beforeEach(() => {
    db = fakeIndexedDb()
    vi.stubGlobal('indexedDB', db.factory)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('gives a copy back to the person it was kept for, with its time', async () => {
    rememberUser(ana)
    await saveCopy('fisa', { entries: [1] })
    const copy = await loadCopy('fisa')
    expect(copy?.data).toEqual({ entries: [1] })
    expect(Date.parse(copy!.savedAt)).toBeCloseTo(Date.now(), -4)

    rememberUser(dan)
    expect(await loadCopy('fisa')).toBeNull()
  })

  it('keeps nothing while nobody is known, and nothing after the clearing', async () => {
    await saveCopy('fisa', 1)
    expect(db.data.size).toBe(0)

    rememberUser(ana)
    await saveCopy('fisa', 1)
    expect(db.data.size).toBe(1)
    await clearOffline()
    expect(db.data.size).toBe(0)
    expect(lastUser()).toBeNull()
  })

  it.each([
    ['a teacher', { ...ana, role: 'TEACHER' as const }],
    ['an admin', { ...ana, role: 'ADMIN' as const }],
    ['a student whose agreement was taken back', { ...ana, consentNeeded: true }],
    ['an account not yet approved', { ...ana, status: 'PENDING_APPROVAL' as const }],
  ])('keeps nothing for %s, and drops what was there', async (_, user) => {
    rememberUser(ana)
    await saveCopy('fisa', 1)
    rememberUser(user)
    expect(lastUser()).toBeNull()
    await vi.waitFor(() => expect(db.data.size).toBe(0))
  })

  it.each([
    ['is missing', undefined],
    ['fails to open', fakeIndexedDb(true).factory],
    ['is blocked', { open: () => { throw new DOMException('blocked', 'SecurityError') } }],
  ])('keeps nothing, quietly, where IndexedDB %s', async (_, factory) => {
    vi.stubGlobal('indexedDB', factory)
    rememberUser(ana)
    await saveCopy('fisa', 1)
    expect(await loadCopy('fisa')).toBeNull()
    await clearOffline()
  })
})
