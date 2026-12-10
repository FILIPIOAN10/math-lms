import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/ink', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ink')>()),
  drawGrid: vi.fn(),
  drawStrokes: vi.fn(),
}))

import { drawStrokes, type InkDoc } from '@/lib/ink'
import { deleteInkDraft, inkDraftKey, inkPageToFile, loadInkDraft, saveInkDraft } from '@/lib/inkDraft'

/** Just enough IndexedDB for one object store: open, get, put, delete (callbacks fire on the next tick). */
function fakeIndexedDb(failOpen = false) {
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

const doc: InkDoc = {
  current: 1,
  pages: [
    { strokes: [{ color: '#000', size: 2, points: [[1, 2, 0.5]] }], past: [[]], future: [] },
    { strokes: [], past: [], future: [[{ color: '#f00', size: 4, points: [[3, 4, 0.5]] }]] },
  ],
}

describe('inkDraft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('names a draft by attempt and question', () => {
    expect(inkDraftKey(12, 34)).toBe('ink:12:34')
  })

  describe('with IndexedDB', () => {
    let fake: ReturnType<typeof fakeIndexedDb>
    beforeEach(() => {
      fake = fakeIndexedDb()
      vi.stubGlobal('indexedDB', fake.factory)
    })

    it('keeps only the strokes, reads them back and forgets them on delete', async () => {
      await saveInkDraft('ink:1:2', doc)

      const loaded = await loadInkDraft('ink:1:2')
      expect(loaded).toEqual({
        current: 1,
        pages: [
          { strokes: doc.pages[0].strokes, past: [], future: [] },
          { strokes: [], past: [], future: [] },
        ],
      })

      await deleteInkDraft('ink:1:2')
      expect(await loadInkDraft('ink:1:2')).toBeNull()
    })

    it('a draft never saved is null', async () => {
      expect(await loadInkDraft('ink:9:9')).toBeNull()
    })
  })

  it('a database that will not open keeps nothing and never throws', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb(true).factory)

    await saveInkDraft('ink:1:2', doc)
    expect(await loadInkDraft('ink:1:2')).toBeNull()
    await expect(deleteInkDraft('ink:1:2')).resolves.toBeUndefined()
  })

  it('without IndexedDB (private mode) the draft is simply not kept', async () => {
    vi.stubGlobal('indexedDB', undefined)

    await expect(saveInkDraft('ink:1:2', doc)).resolves.toBeUndefined()
    expect(await loadInkDraft('ink:1:2')).toBeNull()
    await expect(deleteInkDraft('ink:1:2')).resolves.toBeUndefined()
  })

  describe('inkPageToFile', () => {
    it('turns a page into a numbered JPEG with its strokes drawn', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D)
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
        callback(new Blob(['x'], { type: 'image/jpeg' }))
      })

      const file = await inkPageToFile(doc.pages[0], 1)

      expect(file.name).toBe('scris-pe-ecran-2.jpg')
      expect(file.type).toBe('image/jpeg')
      expect(drawStrokes).toHaveBeenCalledWith(expect.anything(), doc.pages[0].strokes)
    })

    it('says so when the device cannot draw', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
      await expect(inkPageToFile(doc.pages[0], 0)).rejects.toThrow('Desenul nu poate fi salvat pe acest dispozitiv.')
    })

    it('says so when the picture cannot be made', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D)
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
        callback(null)
      })
      await expect(inkPageToFile(doc.pages[0], 0)).rejects.toThrow('Desenul nu poate fi salvat')
    })
  })
})
