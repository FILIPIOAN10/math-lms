import { describe, expect, it } from 'vitest'
import {
  PalmGuard, addPage, addStroke, clearPage, emptyDoc, emptyPage, erase, nonEmptyPages, redo, toPagePoint, undo,
  type Stroke,
} from '@/lib/ink'

const line = (x: number, y: number): Stroke => ({ color: '#000', size: 4, points: [[x, y, 0.5], [x + 100, y, 0.5]] })

describe('ink', () => {
  it('undo after three lines leaves two; redo brings the third back', () => {
    let page = emptyPage()
    page = addStroke(page, line(0, 0))
    page = addStroke(page, line(0, 100))
    page = addStroke(page, line(0, 200))
    page = undo(page)
    expect(page.strokes).toHaveLength(2)
    page = redo(page)
    expect(page.strokes).toHaveLength(3)
  })

  it('a new line after undo empties redo', () => {
    let page = addStroke(addStroke(emptyPage(), line(0, 0)), line(0, 100))
    page = undo(page)
    page = addStroke(page, line(0, 300))
    expect(redo(page).strokes).toEqual(page.strokes)
  })

  it('the eraser takes away only the lines it touches, and undo brings them back', () => {
    let page = addStroke(addStroke(emptyPage(), line(0, 0)), line(0, 200))
    page = erase(page, 50, 3, 10)
    expect(page.strokes).toHaveLength(1)
    expect(page.strokes[0].points[0][1]).toBe(200)
    expect(undo(page).strokes).toHaveLength(2)
  })

  it('an eraser that touches nothing changes nothing (and adds no undo step)', () => {
    const page = addStroke(emptyPage(), line(0, 0))
    expect(erase(page, 500, 500, 10)).toBe(page)
  })

  it('clearing a page can be undone', () => {
    const page = clearPage(addStroke(emptyPage(), line(0, 0)))
    expect(page.strokes).toHaveLength(0)
    expect(undo(page).strokes).toHaveLength(1)
  })

  it('pages: up to the limit, and only the drawn ones are sent', () => {
    let doc = emptyDoc()
    doc = addPage(doc, 2)
    doc = addPage(doc, 2) // over the limit: nothing
    expect(doc.pages).toHaveLength(2)
    expect(doc.current).toBe(1)
    doc = { ...doc, pages: [doc.pages[0], addStroke(doc.pages[1], line(0, 0))] }
    expect(nonEmptyPages(doc)).toHaveLength(1)
  })

  it('maps a point on the screen to the fixed page', () => {
    const rect = { left: 10, top: 20, width: 620, height: 877 }
    expect(toPagePoint(10 + 310, 20 + 438.5, rect)).toEqual([620, 877])
  })

  it('once a pen was seen, a finger no longer draws (the palm)', () => {
    const guard = new PalmGuard()
    expect(guard.draws('touch')).toBe(true)
    expect(guard.draws('pen')).toBe(true)
    expect(guard.draws('touch')).toBe(false)
    expect(guard.draws('mouse')).toBe(true)
  })
})
