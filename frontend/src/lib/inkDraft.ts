import { PAGE_HEIGHT, PAGE_WIDTH, drawGrid, drawStrokes, type InkDoc, type InkPage } from '@/lib/ink'

/**
 * 6.2: the drawing in progress, kept in IndexedDB (localStorage is too small for strokes) under `ink:<attempt>:<item>`,
 * so a closed editor or a refresh does not lose it. Where IndexedDB is missing (old browser, private mode, tests)
 * the draft is simply not kept.
 */
const DB = 'mathlms-ink'
const STORE = 'drafts'

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

export function inkDraftKey(attemptId: number, itemId: number): string {
  return `ink:${attemptId}:${itemId}`
}

export async function loadInkDraft(key: string): Promise<InkDoc | null> {
  const db = await open()
  if (!db) return null
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key)
    request.onsuccess = () => resolve((request.result as InkDoc | undefined) ?? null)
    request.onerror = () => resolve(null)
  })
}

export async function saveInkDraft(key: string, doc: InkDoc): Promise<void> {
  const db = await open()
  if (!db) return
  // Only the strokes: the undo history stays in memory.
  const slim: InkDoc = { current: doc.current, pages: doc.pages.map((p) => ({ strokes: p.strokes, past: [], future: [] })) }
  db.transaction(STORE, 'readwrite').objectStore(STORE).put(slim, key)
}

export async function deleteInkDraft(key: string): Promise<void> {
  const db = await open()
  if (!db) return
  db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key)
}

/** A drawn page as a JPEG, grid included, ready for the same upload as a photo. */
export function inkPageToFile(page: InkPage, index: number): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_WIDTH
  canvas.height = PAGE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('Desenul nu poate fi salvat pe acest dispozitiv.'))
  drawGrid(ctx)
  drawStrokes(ctx, page.strokes)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Desenul nu poate fi salvat pe acest dispozitiv.'))
      else resolve(new File([blob], `scris-pe-ecran-${index + 1}.jpg`, { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.85)
  })
}
