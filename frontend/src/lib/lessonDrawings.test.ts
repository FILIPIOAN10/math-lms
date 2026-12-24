import { describe, expect, it } from 'vitest'
import type { ChapterDrawings, LessonDrawing } from '@/lib/api'
import {
  chapterToOpen, drawingPlace, drawingState, leftIn, nextAfterDecision, nextChapterWithDrawings, reviewKey, reviewProgress,
} from '@/lib/lessonDrawings'

const WHEN = '2026-12-23T10:00:00Z'

const drawing = (id: number, over: Partial<LessonDrawing> = {}): LessonDrawing => ({
  id, photoId: 100 + id, page: 1, bookPage: 144, number: 1, description: `Desenul ${id}`, status: 'PENDING',
  decidedAt: null, decidedBy: null, ...over,
})
const approved = (id: number) => drawing(id, { status: 'APPROVED', decidedAt: WHEN, decidedBy: 'Prof' })
const byCheck = (id: number) => drawing(id, { status: 'APPROVED' })
const rejected = (id: number) => drawing(id, { status: 'REJECTED', decidedAt: WHEN, decidedBy: 'Prof' })
const chapter = (chapterId: number, ...drawings: LessonDrawing[]): ChapterDrawings => ({
  chapterId, code: `A${chapterId}`, title: `Capitolul ${chapterId}`, drawings,
})

describe('how much is left', () => {
  it('counts what waits in a chapter, and the teacher\'s own work over all of them', () => {
    const chapters = [chapter(1, approved(1), byCheck(2), drawing(3)), chapter(2, rejected(4), drawing(5), drawing(6))]
    expect(chapters.map(leftIn)).toEqual([1, 2])
    // the one the automatic check approved was never the teacher's to do
    expect(reviewProgress(chapters)).toEqual({ done: 2, left: 3, total: 5 })
    expect(reviewProgress([])).toEqual({ done: 0, left: 0, total: 0 })
  })

  it('counts a drawing whose picture changed after the decision as left again', () => {
    expect(reviewProgress([chapter(1, drawing(1, { decidedAt: WHEN, decidedBy: 'Prof' }))])).toEqual({ done: 0, left: 1, total: 1 })
  })
})

describe('which chapter and which drawing', () => {
  const done = chapter(1, approved(1))
  const some = chapter(2, drawing(2))
  const more = chapter(3, drawing(3))

  it('opens on the chapter asked for, else on the first with drawings left', () => {
    expect(chapterToOpen([done, some, more], 3)).toBe(more)
    expect(chapterToOpen([done, some, more], 1)).toBe(done)
    expect(chapterToOpen([done, some, more], null)).toBe(some)
    expect(chapterToOpen([done, some, more], 99)).toBe(some)
    expect(chapterToOpen([done], null)).toBe(done)
    expect(chapterToOpen([], null)).toBeNull()
  })

  it('goes on to the next chapter with drawings left, round to the ones skipped before', () => {
    expect(nextChapterWithDrawings([done, some, more], 2)).toBe(more)
    expect(nextChapterWithDrawings([done, some, more], 3)).toBe(some)
    expect(nextChapterWithDrawings([done, some], 2)).toBeNull()
  })

  it('goes on to the next drawing left, then back to the skipped ones, then to the end', () => {
    const row = [drawing(1), approved(2), drawing(3), drawing(4)]
    expect(nextAfterDecision(row, 1, false)).toBe(3)
    expect(nextAfterDecision(row, 4, false)).toBe(1)
    expect(nextAfterDecision([approved(1), drawing(2)], 2, false)).toBeNull()
    // looking over all of them, the next one comes whatever was decided about it
    expect(nextAfterDecision(row, 1, true)).toBe(2)
    expect(nextAfterDecision(row, 4, true)).toBe(1)
    expect(nextAfterDecision([approved(1), drawing(2)], 2, true)).toBeNull()
  })
})

describe('the words', () => {
  it('says where the figure is in the book', () => {
    expect(drawingPlace(drawing(1, { number: 2 }))).toBe('Pagina 144 din carte, figura 2')
    expect(drawingPlace(drawing(1, { bookPage: null, page: 3 }))).toBe('Poza 3 a capitolului, figura 1')
  })

  it('says who decided and when, or that nobody did', () => {
    expect(drawingState(drawing(1))).toBeNull()
    expect(drawingState(byCheck(1))).toEqual({ tone: 'success', label: 'Aprobat', detail: 'la verificarea automată' })
    expect(drawingState(approved(1))).toEqual({ tone: 'success', label: 'Aprobat', detail: 'de Prof, 23 dec. 2026' })
    expect(drawingState(rejected(1))).toEqual({ tone: 'destructive', label: 'Respins', detail: 'de Prof, 23 dec. 2026' })
    expect(drawingState({ ...rejected(1), decidedBy: null })?.detail).toBe('23 dec. 2026')
    expect(drawingState(drawing(1, { decidedAt: WHEN, decidedBy: 'Prof' }))).toEqual({
      tone: 'warning', label: 'S-a schimbat', detail: 'după hotărârea din 23 dec. 2026: mai uită-te o dată',
    })
  })
})

describe('reviewKey', () => {
  const press = (key: string, over: Partial<KeyboardEvent> = {}) =>
    ({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: document.body, ...over }) as KeyboardEvent

  it('answers with B and N, and moves with the arrows', () => {
    expect(reviewKey(press('b'), false)).toBe('approve')
    expect(reviewKey(press('B'), false)).toBe('approve')
    expect(reviewKey(press('n'), false)).toBe('reject')
    expect(reviewKey(press('ArrowLeft'), false)).toBe('previous')
    expect(reviewKey(press('ArrowRight'), false)).toBe('next')
    expect(reviewKey(press('x'), false)).toBeNull()
  })

  it('leaves alone the browser\'s shortcuts, typing, an open dialog and a key held down', () => {
    expect(reviewKey(press('n', { ctrlKey: true }), false)).toBeNull()
    expect(reviewKey(press('b', { metaKey: true }), false)).toBeNull()
    expect(reviewKey(press('ArrowLeft', { altKey: true }), false)).toBeNull()
    expect(reviewKey(press('b', { target: document.createElement('input') }), false)).toBeNull()
    expect(reviewKey(press('b'), true)).toBeNull()
    expect(reviewKey(press('b', { repeat: true }), false)).toBeNull()
    expect(reviewKey(press('b', { defaultPrevented: true }), false)).toBeNull()
  })
})
