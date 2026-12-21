import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Misconception } from '@/lib/api'
import { queryKeys } from '@/lib/queryKeys'
import { testQueryClient } from '@/test/query'

const api = vi.hoisted(() => ({
  listMisconceptions: vi.fn(), getQuizMisconceptionTags: vi.fn(), tagOption: vi.fn(), createMisconception: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

import { useMisconceptionTagging, useOptionTagging } from '@/lib/useMisconceptionTagging'

const entry = (id: number, name: string): Misconception =>
  ({ id, name, explanation: null, chapter: null, options: 0, editable: true }) as Misconception

function wrapperWith() {
  const client = testQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { client, wrapper }
}

describe('useMisconceptionTagging', () => {
  afterEach(() => vi.resetAllMocks())

  it('is null until both the tags and the catalogue are there, then tags and untags', async () => {
    api.listMisconceptions.mockResolvedValue([entry(4, 'Adună numitorii')])
    api.getQuizMisconceptionTags.mockResolvedValue([{ optionId: 21, misconceptionId: 4 }])
    api.tagOption.mockResolvedValue(undefined)
    const { wrapper } = wrapperWith()
    const { result } = renderHook(() => useMisconceptionTagging(9), { wrapper })
    expect(result.current).toBeNull()

    await waitFor(() => expect(result.current).not.toBeNull())
    expect(api.getQuizMisconceptionTags).toHaveBeenCalledWith(9)
    expect(result.current!.tags).toEqual({ 21: 4 })

    await act(() => result.current!.tag(22, 4))
    expect(api.tagOption).toHaveBeenCalledWith(22, 4)
    expect(result.current!.tags).toEqual({ 21: 4, 22: 4 })
    await act(() => result.current!.tag(21, null))
    expect(result.current!.tags).toEqual({ 22: 4 })
  })

  it('a refused tag throws and changes nothing', async () => {
    api.listMisconceptions.mockResolvedValue([])
    api.getQuizMisconceptionTags.mockResolvedValue([])
    api.tagOption.mockRejectedValue(new Error('403'))
    const { wrapper } = wrapperWith()
    const { result } = renderHook(() => useMisconceptionTagging(9), { wrapper })
    await waitFor(() => expect(result.current).not.toBeNull())
    await expect(result.current!.tag(22, 4)).rejects.toThrow('403')
    expect(result.current!.tags).toEqual({})
  })

  it('stays null when the tags cannot be loaded', async () => {
    api.listMisconceptions.mockResolvedValue([])
    api.getQuizMisconceptionTags.mockRejectedValue(new Error('500'))
    const { wrapper } = wrapperWith()
    const { result } = renderHook(() => useMisconceptionTagging(9), { wrapper })
    await waitFor(() => expect(api.getQuizMisconceptionTags).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(result.current).toBeNull()
  })
})

describe('useOptionTagging', () => {
  afterEach(() => vi.resetAllMocks())

  it('addAndTag puts the new entry in the shared catalogue, sorted, and tags the option with it', async () => {
    api.listMisconceptions.mockResolvedValue([entry(4, 'Semne'), entry(5, 'Ordinea operațiilor')])
    api.createMisconception.mockResolvedValue(entry(6, 'Adună numitorii'))
    api.tagOption.mockResolvedValue(undefined)
    const onTagged = vi.fn()
    const { client, wrapper } = wrapperWith()
    const { result } = renderHook(() => useOptionTagging({}, onTagged), { wrapper })
    await waitFor(() => expect(result.current).not.toBeNull())

    await act(() => result.current!.addAndTag(21, 'Adună numitorii'))

    expect(api.createMisconception).toHaveBeenCalledWith({ name: 'Adună numitorii' })
    expect(client.getQueryData<Misconception[]>(queryKeys.misconceptions.catalogue())!.map((m) => m.name))
      .toEqual(['Adună numitorii', 'Ordinea operațiilor', 'Semne'])
    expect(api.tagOption).toHaveBeenCalledWith(21, 6)
    expect(onTagged).toHaveBeenCalledWith(21, 6)
  })

  it('disabled does not ask for the catalogue', async () => {
    const { wrapper } = wrapperWith()
    const { result } = renderHook(() => useOptionTagging({}, vi.fn(), false), { wrapper })
    await new Promise((r) => setTimeout(r, 20))
    expect(api.listMisconceptions).not.toHaveBeenCalled()
    expect(result.current).toBeNull()
  })
})
