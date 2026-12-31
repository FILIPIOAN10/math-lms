import { act, screen, waitFor } from '@testing-library/react'
import { useQuery } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type User } from '@/lib/api'
import { RETRY_MS, keptOffline, useOfflineCopy } from '@/lib/offlineCopy'
import { rememberUser, saveCopy } from '@/lib/offlineStore'
import { clearCached } from '@/lib/queryClient'
import { fakeIndexedDb } from '@/test/fakeIndexedDb'
import { renderWithQuery, testQueryClient } from '@/test/query'

const ana: User = { email: 'ana@x.ro', fullName: 'Ana', role: 'STUDENT', status: 'ACTIVE' }
const KEY = ['fisa'] as const
const load = vi.fn<() => Promise<string>>()

function Sheet() {
  const query = useQuery(keptOffline(KEY, load))
  const since = useOfflineCopy(KEY, query.refetch)
  return <p>{query.isError ? 'eroare' : query.data ?? 'se încarcă'}{since ? ' (copie)' : ''}</p>
}

describe('keptOffline', () => {
  let db: ReturnType<typeof fakeIndexedDb>
  beforeEach(() => {
    db = fakeIndexedDb()
    vi.stubGlobal('indexedDB', db.factory)
    load.mockReset()
    rememberUser(ana)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps each answer and gives it back when there is no internet', async () => {
    load.mockResolvedValue('de la server')
    const { unmount } = renderWithQuery(<Sheet />)
    await screen.findByText('de la server')
    await waitFor(() => expect(db.data.size).toBe(1))
    unmount()

    load.mockRejectedValue(new TypeError('Failed to fetch'))
    renderWithQuery(<Sheet />)
    expect(await screen.findByText('de la server (copie)')).toBeInTheDocument()

    // back: the server's own answer, and no strip any more
    load.mockResolvedValue('mai nou')
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(await screen.findByText('mai nou')).toBeInTheDocument()
  })

  it('asks again by itself while a copy is shown', async () => {
    await saveCopy('["fisa"]', 'copia')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    load.mockRejectedValue(new TypeError('Failed to fetch'))
    renderWithQuery(<Sheet />)
    await screen.findByText('copia (copie)')

    load.mockResolvedValue('mai nou')
    await act(() => vi.advanceTimersByTimeAsync(RETRY_MS))
    expect(await screen.findByText('mai nou')).toBeInTheDocument()
  })

  it('prefers what the tab holds: a note saved after the copy was made', async () => {
    await saveCopy('["fisa"]', 'copia')
    load.mockRejectedValue(new TypeError('Failed to fetch'))
    const client = testQueryClient()
    client.setQueryData(KEY, 'cu nota', { updatedAt: 1 })
    renderWithQuery(<Sheet />, { client })
    expect(await screen.findByText('cu nota (copie)')).toBeInTheDocument()
  })

  it.each([403, 404, 500, 502])('never hides a %i behind a copy', async (status) => {
    await saveCopy('["fisa"]', 'copia')
    load.mockRejectedValue(new ApiError(status, ''))
    renderWithQuery(<Sheet />)
    expect(await screen.findByText('eroare')).toBeInTheDocument()
  })

  it('says the failure when nothing was kept', async () => {
    load.mockRejectedValue(new TypeError('Failed to fetch'))
    renderWithQuery(<Sheet />)
    expect(await screen.findByText('eroare')).toBeInTheDocument()
  })

  it('does not keep an answer that arrives after the sign-out', async () => {
    let answer: (value: string) => void = () => undefined
    load.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    renderWithQuery(<Sheet />)
    clearCached()
    rememberUser({ ...ana, email: 'dan@x.ro' })
    await act(async () => answer('a Anei'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(db.data.size).toBe(0)
  })
})
